use std::io::ErrorKind;
use std::path::{Path, PathBuf};
use std::process::{Command, Output};

use crate::error::{AppError, Result};

/// Runs `git` in a fixed working directory.
#[derive(Debug, Clone)]
pub struct Git {
    root: PathBuf,
}

impl Git {
    pub fn new(root: impl Into<PathBuf>) -> Self {
        Self { root: root.into() }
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

/// Spawn git with a predictable environment.
pub fn exec(dir: &Path, args: &[&str]) -> Result<Output> {
    let mut cmd = Command::new("git");
    cmd.args(args)
        .current_dir(dir)
        // Never block on an interactive prompt; the UI handles credentials.
        .env("GIT_TERMINAL_PROMPT", "0")
        // Read-only commands (status, diff) must not take the index lock.
        .env("GIT_OPTIONAL_LOCKS", "0");

    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        cmd.creation_flags(CREATE_NO_WINDOW);
    }

    cmd.output().map_err(|e| match e.kind() {
        ErrorKind::NotFound => AppError::GitMissing,
        _ => AppError::Io(e),
    })
}

fn fail(args: &[&str], out: &Output) -> AppError {
    AppError::Git {
        cmd: args.first().copied().unwrap_or_default().to_owned(),
        msg: String::from_utf8_lossy(&out.stderr).trim().to_owned(),
    }
}
