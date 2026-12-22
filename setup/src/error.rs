//! Every way the setup can fail, each with the sentence the user reads.

use std::fmt;
use std::io;
use std::path::PathBuf;
use std::process::ExitStatus;

#[derive(Debug)]
pub(crate) enum SetupError {
    /// The exe was built without `WINUI_SVELTE_SETUP_FEED_URL`.
    NoFeedUrl,
    /// Neither `--root <folder>` nor `%LOCALAPPDATA%` names a folder.
    RootMissing,
    Network {
        url: String,
        source: Box<ureq::Error>,
    },
    Io {
        action: &'static str,
        path: PathBuf,
        source: io::Error,
    },
    FeedUnreadable(serde_json::Error),
    NoRelease,
    VersionNotInFeed(String),
    UnsafeFileName(String),
    HashMismatch(String),
    Unpack(zip::result::ZipError),
    LauncherMissing(PathBuf),
    RegisterFailed(ExitStatus),
}

impl SetupError {
    pub(crate) fn file_error(
        action: &'static str,
        path: impl Into<PathBuf>,
        source: io::Error,
    ) -> Self {
        Self::Io {
            action,
            path: path.into(),
            source,
        }
    }
}

impl fmt::Display for SetupError {
    fn fmt(&self, formatter: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::NoFeedUrl => write!(formatter, "this setup was built without an update feed"),
            Self::RootMissing => write!(formatter, "no install folder: %LOCALAPPDATA% is not set"),
            Self::Network { url, .. } => write!(formatter, "could not download {url}"),
            Self::Io { action, path, .. } => {
                write!(formatter, "could not {action} {}", path.display())
            }
            Self::FeedUnreadable(_) => write!(formatter, "the update feed is not readable"),
            Self::NoRelease => write!(formatter, "the update feed lists no release"),
            Self::VersionNotInFeed(version) => {
                write!(formatter, "the update feed does not list version {version}")
            }
            Self::UnsafeFileName(file) => {
                write!(formatter, "the update feed names an unsafe file: {file}")
            }
            Self::HashMismatch(file) => {
                write!(formatter, "{file} does not match the feed's SHA-256")
            }
            Self::Unpack(_) => write!(formatter, "the release could not be unpacked"),
            Self::LauncherMissing(path) => {
                write!(
                    formatter,
                    "the release has no launcher at {}",
                    path.display()
                )
            }
            Self::RegisterFailed(status) => {
                write!(
                    formatter,
                    "the launcher could not register the app ({status})"
                )
            }
        }
    }
}

impl std::error::Error for SetupError {
    fn source(&self) -> Option<&(dyn std::error::Error + 'static)> {
        match self {
            Self::Network { source, .. } => Some(source.as_ref()),
            Self::Io { source, .. } => Some(source),
            Self::FeedUnreadable(source) => Some(source),
            Self::Unpack(source) => Some(source),
            Self::NoFeedUrl
            | Self::RootMissing
            | Self::NoRelease
            | Self::VersionNotInFeed(_)
            | Self::UnsafeFileName(_)
            | Self::HashMismatch(_)
            | Self::LauncherMissing(_)
            | Self::RegisterFailed(_) => None,
        }
    }
}

/// The error and its causes, one per line, for the message box.
pub(crate) fn describe_chain(error: &dyn std::error::Error) -> String {
    let mut text = error.to_string();
    let mut cause = error.source();
    while let Some(inner) = cause {
        text.push('\n');
        text.push_str(&inner.to_string());
        cause = inner.source();
    }
    text
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_chain_lists_each_cause_on_its_own_line() {
        let error = SetupError::file_error(
            "write",
            "C:/x",
            io::Error::new(io::ErrorKind::PermissionDenied, "denied"),
        );
        assert_eq!(describe_chain(&error), "could not write C:/x\ndenied");
    }
}
