//! Credential prompts from git and ssh, answered in an app dialog.
//!
//! git (`GIT_ASKPASS`) and ssh (`SSH_ASKPASS`) run a helper program with the
//! prompt as its argument and read the answer from its stdout. The helper is
//! this same executable: `main` checks `EVOLIX_ASKPASS` first and, when set,
//! runs `helper()` instead of the app. The helper sends the prompt to the
//! running app over a loopback socket (guarded by a random token), the app
//! shows a dialog, and the answer goes back the same way.
//!
//! Protocol: one JSON line `Request` → `ok\n<answer>` or `cancel\n`.

use std::collections::HashMap;
use std::hash::{BuildHasher, Hasher};
use std::io::{BufRead, BufReader, Read, Write};
use std::net::{Ipv4Addr, TcpListener, TcpStream};
use std::sync::atomic::{AtomicU32, Ordering};
use std::sync::{Arc, Mutex, OnceLock};
use std::time::Duration;

use serde::{Deserialize, Serialize};

use crate::error::Result;

/// `port:token` of the running app; set only in git's environment.
const ADDR_VAR: &str = "EVOLIX_ASKPASS";
/// Frontend event carrying an `Ask`.
pub const EVENT: &str = "askpass://ask";
/// Frontend event: prompts closed without an answer (ids).
pub const CLOSED: &str = "askpass://closed";

/// Which job asked (repo id), so ending a job closes its prompts.
pub const TAG_VAR: &str = "EVOLIX_ASKPASS_TAG";

#[derive(Serialize, Deserialize)]
struct Request {
    token: String,
    prompt: String,
    /// ssh's `SSH_ASKPASS_PROMPT`: "" (answer), "confirm" (yes/no), "none" (info).
    mode: String,
    tag: Option<u32>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum AskKind {
    /// Username and the like: plain input.
    Text,
    /// Password, passphrase, PIN, token: hidden input.
    Secret,
    /// yes / no (ssh host key, key confirmation).
    Confirm,
    /// Message only; already answered.
    Info,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Ask {
    pub id: u32,
    pub kind: AskKind,
    pub prompt: String,
    pub tag: Option<u32>,
}

struct Pending {
    stream: TcpStream,
    tag: Option<u32>,
}

/// The app side: listens for helpers, holds their sockets until answered.
pub struct Askpass {
    pending: Mutex<HashMap<u32, Pending>>,
    next: AtomicU32,
}

/// Environment for git processes (empty until `serve` ran).
static ENV: OnceLock<Vec<(String, String)>> = OnceLock::new();

pub fn env() -> &'static [(String, String)] {
    ENV.get().map(Vec::as_slice).unwrap_or_default()
}

/// Start listening; `on_ask` gets each prompt to show.
pub fn serve(on_ask: impl Fn(Ask) + Send + Sync + 'static) -> Result<Arc<Askpass>> {
    let listener = TcpListener::bind((Ipv4Addr::LOCALHOST, 0))?;
    let port = listener.local_addr()?.port();
    let token = token();
    let exe = std::env::current_exe()?.display().to_string();
    let _ = ENV.set(vec![
        ("GIT_ASKPASS".into(), exe.clone()),
        ("SSH_ASKPASS".into(), exe),
        // OpenSSH ≥ 8.4: use the helper even with a terminal attached.
        ("SSH_ASKPASS_REQUIRE".into(), "force".into()),
        (ADDR_VAR.into(), format!("{port}:{token}")),
    ]);

    let me = Arc::new(Askpass {
        pending: Mutex::new(HashMap::new()),
        next: AtomicU32::new(0),
    });
    let on_ask = Arc::new(on_ask);
    let app = me.clone();
    std::thread::Builder::new()
        .name("askpass".into())
        .spawn(move || {
            for stream in listener.incoming().flatten() {
                let (app, on_ask, token) = (app.clone(), on_ask.clone(), token.clone());
                std::thread::spawn(move || app.accept(stream, &token, &*on_ask));
            }
        })?;
    Ok(me)
}

impl Askpass {
    fn accept(&self, stream: TcpStream, token: &str, on_ask: &dyn Fn(Ask)) {
        let _ = stream.set_read_timeout(Some(Duration::from_secs(5)));
        let mut line = String::new();
        let Ok(mut reader) = stream.try_clone().map(BufReader::new) else {
            return;
        };
        if reader.read_line(&mut line).is_err() {
            return;
        }
        let Ok(req) = serde_json::from_str::<Request>(&line) else {
            return;
        };
        if req.token != token {
            tracing::warn!("askpass: bad token");
            return;
        }
        let _ = stream.set_read_timeout(None);
        let kind = kind(&req.prompt, &req.mode);
        let id = self.next.fetch_add(1, Ordering::Relaxed) + 1;
        let prompt = req.prompt.trim().to_owned();
        if kind == AskKind::Info {
            answer(stream, Some(""));
        } else {
            let tag = req.tag;
            self.pending
                .lock()
                .expect("askpass lock")
                .insert(id, Pending { stream, tag });
        }
        on_ask(Ask {
            id,
            kind,
            prompt,
            tag: req.tag,
        });
    }

    /// Answer prompt `id` (`None` = cancel). Unknown ids are ignored.
    pub fn reply(&self, id: u32, value: Option<&str>) {
        let p = self.pending.lock().expect("askpass lock").remove(&id);
        if let Some(p) = p {
            answer(p.stream, value);
        }
    }

    /// Cancel the prompts of a finished job; returns their ids.
    pub fn cancel(&self, tag: u32) -> Vec<u32> {
        let mut pending = self.pending.lock().expect("askpass lock");
        let ids: Vec<u32> = pending
            .iter()
            .filter(|(_, p)| p.tag == Some(tag))
            .map(|(id, _)| *id)
            .collect();
        for id in &ids {
            if let Some(p) = pending.remove(id) {
                answer(p.stream, None);
            }
        }
        ids
    }
}

fn answer(mut stream: TcpStream, value: Option<&str>) {
    let msg = match value {
        Some(v) => format!("ok\n{v}"),
        None => "cancel\n".into(),
    };
    let _ = stream.write_all(msg.as_bytes());
}

fn kind(prompt: &str, mode: &str) -> AskKind {
    match mode {
        "none" => return AskKind::Info,
        "confirm" => return AskKind::Confirm,
        _ => {}
    }
    let p = prompt.to_lowercase();
    if p.contains("(yes/no") {
        AskKind::Confirm
    } else if ["password", "passphrase", "pin", "token", "secret"]
        .iter()
        .any(|w| p.contains(w))
    {
        AskKind::Secret
    } else {
        AskKind::Text
    }
}

/// 128 random bits from the OS (std seeds `RandomState` from it).
fn token() -> String {
    let part = || {
        let mut h = std::collections::hash_map::RandomState::new().build_hasher();
        h.write_u128(
            std::time::SystemTime::UNIX_EPOCH
                .elapsed()
                .map_or(0, |d| d.as_nanos()),
        );
        h.finish()
    };
    format!("{:016x}{:016x}", part(), part())
}

/// Helper mode: when started by git / ssh as the askpass program, ask the app
/// and print the answer. Returns the exit code, or `None` in a normal launch.
pub fn helper() -> Option<i32> {
    let addr = std::env::var(ADDR_VAR).ok()?;
    let prompt = std::env::args().nth(1).unwrap_or_default();
    let mode = std::env::var("SSH_ASKPASS_PROMPT").unwrap_or_default();
    let tag = std::env::var(TAG_VAR).ok().and_then(|t| t.parse().ok());
    Some(match ask(&addr, prompt, mode, tag) {
        Some(v) => {
            println!("{v}");
            0
        }
        None => 1,
    })
}

fn ask(addr: &str, prompt: String, mode: String, tag: Option<u32>) -> Option<String> {
    let (port, token) = addr.split_once(':')?;
    let mut stream = TcpStream::connect((Ipv4Addr::LOCALHOST, port.parse::<u16>().ok()?)).ok()?;
    let req = Request {
        token: token.to_owned(),
        prompt,
        mode,
        tag,
    };
    let mut line = serde_json::to_string(&req).ok()?;
    line.push('\n');
    stream.write_all(line.as_bytes()).ok()?;
    let mut reply = String::new();
    stream.read_to_string(&mut reply).ok()?;
    reply.strip_prefix("ok\n").map(str::to_owned)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::mpsc;

    fn addr() -> String {
        env()
            .iter()
            .find(|(k, _)| k == ADDR_VAR)
            .map(|(_, v)| v.clone())
            .unwrap()
    }

    #[test]
    fn round_trip() {
        let (tx, rx) = mpsc::channel();
        let app = serve(move |a| tx.send(a).unwrap()).unwrap();
        let addr = addr();

        // Answered.
        let a2 = addr.clone();
        let h = std::thread::spawn(move || {
            ask(
                &a2,
                "Password for 'https://u@host': ".into(),
                String::new(),
                None,
            )
        });
        let q = rx.recv_timeout(Duration::from_secs(3)).unwrap();
        assert_eq!(q.kind, AskKind::Secret);
        assert_eq!(q.prompt, "Password for 'https://u@host':");
        app.reply(q.id, Some("p w"));
        assert_eq!(h.join().unwrap().as_deref(), Some("p w"));

        // Cancelled by its job ending.
        let a2 = addr.clone();
        let h = std::thread::spawn(move || {
            ask(
                &a2,
                "Username for 'https://host': ".into(),
                String::new(),
                Some(7),
            )
        });
        let q = rx.recv_timeout(Duration::from_secs(3)).unwrap();
        assert_eq!(q.kind, AskKind::Text);
        assert_eq!(app.cancel(7), vec![q.id]);
        assert_eq!(h.join().unwrap(), None);

        // Wrong token: refused, nothing shown.
        let bad = format!("{}:nope", addr.split_once(':').unwrap().0);
        assert_eq!(ask(&bad, "x".into(), String::new(), None), None);
        assert!(rx.recv_timeout(Duration::from_millis(200)).is_err());
    }

    /// Real git → the built app binary in helper mode → this server.
    /// `cargo build` first, then `EVOLIX_EXE=<target>/debug/evolix cargo test helper_e2e -- --ignored`.
    #[test]
    #[ignore]
    fn helper_e2e() {
        let exe = std::env::var("EVOLIX_EXE").expect("EVOLIX_EXE");
        let (tx, rx) = mpsc::channel();
        let app = serve(move |a| tx.send(a).unwrap()).unwrap();
        let replier = std::thread::spawn(move || {
            for _ in 0..2 {
                let q = rx.recv_timeout(Duration::from_secs(10)).unwrap();
                let v = if q.kind == AskKind::Secret {
                    "s3cret"
                } else {
                    "me"
                };
                app.reply(q.id, Some(v));
            }
        });
        let mut child = std::process::Command::new("git")
            .args(["-c", "credential.helper=", "credential", "fill"])
            .envs(env().iter().map(|(k, v)| (k, v)))
            .env("GIT_ASKPASS", &exe)
            .stdin(std::process::Stdio::piped())
            .stdout(std::process::Stdio::piped())
            .spawn()
            .unwrap();
        child
            .stdin
            .take()
            .unwrap()
            .write_all(b"protocol=https\nhost=example.com\n\n")
            .unwrap();
        let out = child.wait_with_output().unwrap();
        replier.join().unwrap();
        let text = String::from_utf8_lossy(&out.stdout);
        assert!(text.contains("username=me"), "{text}");
        assert!(text.contains("password=s3cret"), "{text}");
    }

    #[test]
    fn kinds() {
        assert_eq!(kind("Enter passphrase for key '/k':", ""), AskKind::Secret);
        assert_eq!(kind("Username for 'https://h':", ""), AskKind::Text);
        assert_eq!(
            kind(
                "Are you sure you want to continue connecting (yes/no/[fingerprint])?",
                ""
            ),
            AskKind::Confirm
        );
        assert_eq!(kind("Allow use of key?", "confirm"), AskKind::Confirm);
        assert_eq!(kind("Touch your key", "none"), AskKind::Info);
        assert_ne!(token(), token());
    }
}
