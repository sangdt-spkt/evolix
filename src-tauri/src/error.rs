use serde::ser::{Serialize, SerializeStruct, Serializer};

/// Every command returns this error. Serialized to the frontend as `{ code, msg }`.
#[derive(Debug, thiserror::Error)]
pub enum AppError {
    #[error("not a git repository: {0}")]
    NotRepo(String),

    #[error("git was not found on PATH")]
    GitMissing,

    #[error("git {cmd} failed: {msg}")]
    Git { cmd: String, msg: String },

    #[error("repository is not open (id {0})")]
    NoRepo(u32),

    #[error(transparent)]
    Io(#[from] std::io::Error),

    #[error("{0}")]
    Other(String),
}

impl AppError {
    pub fn code(&self) -> &'static str {
        match self {
            Self::NotRepo(_) => "not_repo",
            Self::GitMissing => "git_missing",
            Self::Git { .. } => "git",
            Self::NoRepo(_) => "no_repo",
            Self::Io(_) => "io",
            Self::Other(_) => "other",
        }
    }
}

impl Serialize for AppError {
    fn serialize<S: Serializer>(&self, ser: S) -> std::result::Result<S::Ok, S::Error> {
        let mut s = ser.serialize_struct("AppError", 2)?;
        s.serialize_field("code", self.code())?;
        s.serialize_field("msg", &self.to_string())?;
        s.end()
    }
}

pub type Result<T> = std::result::Result<T, AppError>;
