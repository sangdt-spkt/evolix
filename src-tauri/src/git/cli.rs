use std::io::{ErrorKind, Write};
use std::path::{Path, PathBuf};
use std::process::{Child, Command, Output, Stdio};
use std::sync::{Arc, OnceLock};

use crate::askpass;
use crate::error::{AppError, Result};

/// Runs `git` in a fixed working directory.
#[derive(Debug, Clone)]
pub struct Git {
    root: PathBuf,
    /// `.git` directory (differs from `root/.git` in linked worktrees), resolved once.
    dir: Arc<OnceLock<PathBuf>>,
}

impl Git {
    pub fn new(root: impl Into<PathBuf>) -> Self {
        Self {
            root: root.into(),
            dir: Arc::default(),
        }
    }

    pub fn root(&self) -> &Path {
        &self.root
    }

    /// Absolute git directory.
    pub fn dir(&self) -> Result<&Path> {
        if let Some(d) = self.dir.get() {
            return Ok(d);
        }
        let out = self.run(&["rev-parse", "--absolute-git-dir"])?;
        let d = PathBuf::from(String::from_utf8_lossy(&out).trim_end());
        Ok(self.dir.get_or_init(|| d))
    }

    /// Run and keep the output whatever the exit code (callers inspect it).
    pub fn output(&self, args: &[&str]) -> Result<Output> {
        exec(&self.root, args)
    }

    /// Run and return stdout. Non-zero exit is an error.
    pub fn run(&self, args: &[&str]) -> Result<Vec<u8>> {
        let out = exec(&self.root, args)?;
        if out.status.success() {
            Ok(out.stdout)
        } else {
            Err(fail(args, &out))
        }
    }

    /// Run with `input` on stdin (e.g. `--pathspec-from-file=-`). Avoids
    /// command-line length limits when acting on many paths.
    pub fn run_stdin(&self, args: &[&str], input: &[u8]) -> Result<Vec<u8>> {
        let mut child = command(&self.root, args)
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .stderr(Stdio::piped())
            .spawn()
            .map_err(spawn_err)?;
        // Write on another thread so a full stdout pipe can't deadlock us.
        let mut stdin = child.stdin.take().expect("piped stdin");
        let input = input.to_vec();
        let writer = std::thread::spawn(move || stdin.write_all(&input));
        let out = child.wait_with_output()?;
        writer.join().expect("stdin writer")?;
        if out.status.success() {
            Ok(out.stdout)
        } else {
            Err(fail(args, &out))
        }
    }

    /// Start with stdout piped for reading as it comes (stderr discarded).
    pub fn stream(&self, args: &[&str]) -> Result<Child> {
        command(&self.root, args)
            .stdin(Stdio::null())
            .stdout(Stdio::piped())
            .stderr(Stdio::null())
            .spawn()
            .map_err(spawn_err)
    }

    /// Start without waiting; stdout is discarded, stderr is piped (progress).
    /// `tag` marks credential prompts from this process (see `askpass`).
    pub fn spawn(&self, args: &[&str], tag: u32) -> Result<Child> {
        command(&self.root, args)
            .env(askpass::TAG_VAR, tag.to_string())
            .stdin(Stdio::null())
            .stdout(Stdio::null())
            .stderr(Stdio::piped())
            .spawn()
            .map_err(spawn_err)
    }

    /// Run and return trimmed stdout as text; exit code 1 means "no value" (e.g. `symbolic-ref -q`
    /// on a detached HEAD) and yields `None` instead of an error.
    pub fn text_opt(&self, args: &[&str]) -> Result<Option<String>> {
        let out = exec(&self.root, args)?;
        match out.status.code() {
            Some(0) => Ok(Some(
                String::from_utf8_lossy(&out.stdout).trim_end().to_owned(),
            )),
            Some(1) => Ok(None),
            _ => Err(fail(args, &out)),
        }
    }
}

/// Run git to completion and collect its output.
pub fn exec(dir: &Path, args: &[&str]) -> Result<Output> {
    command(dir, args).output().map_err(spawn_err)
}

/// A git command with a predictable environment.
fn command(dir: &Path, args: &[&str]) -> Command {
    let mut cmd = Command::new("git");
    cmd.args(args)
        .current_dir(dir)
        // Never block on an interactive prompt; the UI handles credentials.
        .env("GIT_TERMINAL_PROMPT", "0")
        // Read-only commands (status, diff) must not take the index lock.
        .env("GIT_OPTIONAL_LOCKS", "0")
        // No terminal to edit in: `:` makes git keep the prepared message
        // (merge/rebase/cherry-pick --continue).
        .env("GIT_EDITOR", ":")
        // Credential prompts go to an app dialog.
        .envs(askpass::env().iter().map(|(k, v)| (k, v)));

    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        cmd.creation_flags(CREATE_NO_WINDOW);
    }

    cmd
}

fn spawn_err(e: std::io::Error) -> AppError {
    match e.kind() {
        ErrorKind::NotFound => AppError::GitMissing,
        _ => AppError::Io(e),
    }
}

fn fail(args: &[&str], out: &Output) -> AppError {
    git_err(args, &String::from_utf8_lossy(&out.stderr))
}

pub fn git_err(args: &[&str], stderr: &str) -> AppError {
    AppError::Git {
        cmd: args.first().copied().unwrap_or_default().to_owned(),
        msg: stderr.trim().to_owned(),
    }
}
