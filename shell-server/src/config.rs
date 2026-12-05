//! `shell-server.conf` beside the executable, written when the app is staged.
//! One tab-separated line each: `app`, `command`, `task`.
use std::io;
use std::path::{Path, PathBuf};

use windows::core::GUID;

const CONFIG_NAME: &str = "shell-server.conf";

/// How the app is started when it is not running.
#[derive(Clone)]
pub(crate) struct App {
    pub(crate) executable: PathBuf,
    /// Passed to the app as written: a command line, not one argument.
    pub(crate) parameters: String,
}

/// What a class is.
pub(crate) enum Kind {
    Command { title: String },
    Task,
}

pub(crate) struct Class {
    pub(crate) id: GUID,
    pub(crate) kind: Kind,
}

pub(crate) struct Config {
    pub(crate) app: App,
    pub(crate) classes: Vec<Class>,
}

fn invalid(line: &str) -> io::Error {
    io::Error::new(io::ErrorKind::InvalidData, format!("bad line: {line}"))
}

fn class_id(text: &str) -> Option<GUID> {
    GUID::try_from(text).ok()
}

fn class(fields: &[&str]) -> Option<Class> {
    match *fields {
        ["command", id, title] => Some(Class {
            id: class_id(id)?,
            kind: Kind::Command {
                title: title.to_owned(),
            },
        }),
        ["task", id] => Some(Class {
            id: class_id(id)?,
            kind: Kind::Task,
        }),
        _ => None,
    }
}

fn parse(text: &str, folder: &Path) -> io::Result<Config> {
    let mut app = None;
    let mut classes = Vec::new();
    for line in text.lines().filter(|line| !line.is_empty()) {
        let fields: Vec<&str> = line.split('\t').collect();
        if let ["app", executable, parameters] = *fields.as_slice() {
            app = Some(App {
                executable: folder.join(executable),
                parameters: parameters.to_owned(),
            });
            continue;
        }

        classes.push(class(&fields).ok_or_else(|| invalid(line))?);
    }
    let app = app.ok_or_else(|| invalid("no app line"))?;
    Ok(Config { app, classes })
}

impl Config {
    pub(crate) fn load() -> io::Result<Self> {
        let executable = std::env::current_exe()?;
        let folder = executable.parent().ok_or_else(|| invalid("no folder"))?;
        let text = std::fs::read_to_string(folder.join(CONFIG_NAME))?;
        parse(&text, folder)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reads_app_and_classes() {
        let text = "app\tapp.exe\tmain.js --x\n\
                    command\t6109ff8b-f72b-4ac9-9edb-1f112ef1e72f\tOpen here\n\
                    task\t6109ff8b-f72b-4ac9-9edb-1f112ef1e730\n";
        let config = parse(text, Path::new("C:\\app")).unwrap();
        assert_eq!(config.app.executable, Path::new("C:\\app\\app.exe"));
        assert_eq!(config.app.parameters, "main.js --x");
        assert!(matches!(
            &config.classes[0].kind,
            Kind::Command { title } if title == "Open here"
        ));
        assert!(matches!(config.classes[1].kind, Kind::Task));
    }

    #[test]
    fn refuses_unknown_lines_and_a_missing_app() {
        assert!(parse("nonsense\n", Path::new(".")).is_err());
        assert!(parse("task\tnot-a-guid\n", Path::new(".")).is_err());
        assert!(parse("", Path::new(".")).is_err());
    }
}
