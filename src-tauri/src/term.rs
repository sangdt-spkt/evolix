//! Integrated terminal: one PTY per tab running the user's shell.
//!
//! Output is read on a thread and handed to `on_data` as raw bytes (the
//! frontend's xterm decodes UTF-8, split sequences included). A second thread
//! waits for the shell to exit, drops the PTY (needed on Windows for the
//! reader to see EOF), lets the reader drain, then reports the exit code.

use std::collections::HashMap;
use std::io::{Read, Write};
use std::path::Path;
use std::sync::atomic::{AtomicU32, Ordering};
use std::sync::{Arc, Mutex};
use std::thread;

use portable_pty::{native_pty_system, ChildKiller, CommandBuilder, MasterPty, PtySize};

use crate::error::{AppError, Result};

/// Bytes per read: large enough that a flood (`cat big.log`) arrives in few IPC messages.
const READ_BUF: usize = 64 * 1024;

struct Term {
    master: Box<dyn MasterPty + Send>,
    writer: Box<dyn Write + Send>,
    killer: Box<dyn ChildKiller + Send + Sync>,
}

/// Open terminals, by id.
#[derive(Default)]
pub struct Terms {
    next: AtomicU32,
    by_id: Mutex<HashMap<u32, Term>>,
}

fn pty_err(e: impl std::fmt::Display) -> AppError {
    AppError::Other(format!("terminal: {e}"))
}

/// The shell to run: `custom` (program + args, split on spaces) if set,
/// else `$SHELL` (login) on Unix and PowerShell on Windows.
pub fn shell(custom: Option<&str>) -> CommandBuilder {
    if let Some(line) = custom.map(str::trim).filter(|l| !l.is_empty()) {
        let mut parts = line.split_whitespace();
        let mut cmd = CommandBuilder::new(parts.next().unwrap_or(line));
        cmd.args(parts);
        return cmd;
    }
    if cfg!(windows) {
        let mut cmd = CommandBuilder::new("powershell.exe");
        cmd.arg("-NoLogo");
        cmd
    } else {
        CommandBuilder::new_default_prog()
    }
}

/// Where a terminal starts when no repo is open.
pub fn home() -> std::path::PathBuf {
    std::env::var_os(if cfg!(windows) { "USERPROFILE" } else { "HOME" })
        .map(Into::into)
        .unwrap_or_else(|| ".".into())
}

impl Terms {
    /// Start `cmd` in a new PTY of `cols`×`rows` at `cwd`. Returns its id.
    pub fn open(
        self: &Arc<Self>,
        mut cmd: CommandBuilder,
        cwd: &Path,
        cols: u16,
        rows: u16,
        mut on_data: impl FnMut(Vec<u8>) + Send + 'static,
        on_exit: impl FnOnce(Option<u32>) + Send + 'static,
    ) -> Result<u32> {
        let size = PtySize {
            rows: rows.max(1),
            cols: cols.max(1),
            pixel_width: 0,
            pixel_height: 0,
        };
        let pair = native_pty_system().openpty(size).map_err(pty_err)?;
        cmd.cwd(cwd);
        cmd.env("TERM", "xterm-256color");
        cmd.env("COLORTERM", "truecolor");
        cmd.env("TERM_PROGRAM", "Evolix");
        let mut child = pair.slave.spawn_command(cmd).map_err(pty_err)?;
        // Our copy of the slave must close, or the reader never sees EOF.
        drop(pair.slave);

        let mut reader = pair.master.try_clone_reader().map_err(pty_err)?;
        let writer = pair.master.take_writer().map_err(pty_err)?;
        let id = self.next.fetch_add(1, Ordering::Relaxed) + 1;
        self.by_id.lock().expect("terms lock").insert(
            id,
            Term {
                master: pair.master,
                writer,
                killer: child.clone_killer(),
            },
        );

        let read = thread::Builder::new()
            .name(format!("term-{id}-read"))
            .spawn(move || {
                let mut buf = vec![0u8; READ_BUF];
                loop {
                    match reader.read(&mut buf) {
                        Ok(0) | Err(_) => break,
                        Ok(n) => on_data(buf[..n].to_vec()),
                    }
                }
            })
            .map_err(pty_err)?;

        let terms = self.clone();
        thread::Builder::new()
            .name(format!("term-{id}-wait"))
            .spawn(move || {
                let code = child.wait().ok().map(|s| s.exit_code());
                terms.by_id.lock().expect("terms lock").remove(&id);
                let _ = read.join();
                on_exit(code);
            })
            .map_err(pty_err)?;
        Ok(id)
    }

    fn with<T>(&self, id: u32, f: impl FnOnce(&mut Term) -> Result<T>) -> Result<T> {
        let mut map = self.by_id.lock().expect("terms lock");
        let term = map
            .get_mut(&id)
            .ok_or_else(|| AppError::Other("terminal is closed".into()))?;
        f(term)
    }

    /// Send keyboard input / pasted text.
    pub fn write(&self, id: u32, data: &[u8]) -> Result<()> {
        self.with(id, |t| {
            t.writer.write_all(data)?;
            t.writer.flush()?;
            Ok(())
        })
    }

    pub fn resize(&self, id: u32, cols: u16, rows: u16) -> Result<()> {
        self.with(id, |t| {
            t.master
                .resize(PtySize {
                    rows: rows.max(1),
                    cols: cols.max(1),
                    pixel_width: 0,
                    pixel_height: 0,
                })
                .map_err(pty_err)
        })
    }

    /// Kill the shell. The wait thread cleans up and reports the exit.
    pub fn close(&self, id: u32) {
        if let Some(t) = self.by_id.lock().expect("terms lock").get_mut(&id) {
            let _ = t.killer.kill();
        }
    }
}

#[cfg(all(test, unix))]
mod tests {
    use super::*;
    use std::sync::mpsc;
    use std::time::Duration;

    /// Run `cmd`, optionally type `input`, and collect (output, exit code).
    fn run(cmd: CommandBuilder, input: Option<&str>) -> (String, Option<u32>) {
        let terms = Arc::new(Terms::default());
        let (out_tx, out_rx) = mpsc::channel::<Vec<u8>>();
        let (exit_tx, exit_rx) = mpsc::channel();
        let dir = tempfile::tempdir().unwrap();
        let id = terms
            .open(
                cmd,
                dir.path(),
                80,
                24,
                move |b| {
                    let _ = out_tx.send(b);
                },
                move |c| {
                    let _ = exit_tx.send(c);
                },
            )
            .unwrap();
        if let Some(s) = input {
            terms.write(id, s.as_bytes()).unwrap();
        }
        let code = exit_rx.recv_timeout(Duration::from_secs(10)).expect("exit");
        let out: Vec<u8> = out_rx.try_iter().flatten().collect();
        assert!(terms.write(id, b"x").is_err(), "closed after exit");
        (String::from_utf8_lossy(&out).into_owned(), code)
    }

    #[test]
    fn output_and_exit_code() {
        let mut cmd = CommandBuilder::new("sh");
        cmd.args(["-c", "printf 'hi from pty'; echo; pwd; exit 3"]);
        let (out, code) = run(cmd, None);
        assert!(out.contains("hi from pty"), "{out:?}");
        assert_eq!(code, Some(3));
    }

    #[test]
    fn input_reaches_shell() {
        let cmd = CommandBuilder::new("sh");
        let (out, code) = run(cmd, Some("echo $((40+2))\nexit 0\n"));
        assert!(out.contains("42"), "{out:?}");
        assert_eq!(code, Some(0));
    }

    #[test]
    fn close_kills_shell() {
        let terms = Arc::new(Terms::default());
        let (tx, rx) = mpsc::channel();
        let mut cmd = CommandBuilder::new("sh");
        cmd.args(["-c", "sleep 30"]);
        let id = terms
            .open(
                cmd,
                &home(),
                80,
                24,
                |_| {},
                move |c| {
                    let _ = tx.send(c);
                },
            )
            .unwrap();
        terms.resize(id, 120, 40).unwrap();
        terms.close(id);
        rx.recv_timeout(Duration::from_secs(10))
            .expect("exit after kill");
    }
}
