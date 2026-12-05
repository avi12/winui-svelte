//! `shell-server.conf` beside the executable and the DLL, written when the app is staged.
//! One tab-separated line each: `app`, `command`, `task`,
//! `widget`, `preview`, `thumbnail`.
use std::io;
use std::path::{Path, PathBuf};

use windows::core::GUID;

const CONFIG_NAME: &str = "shell-server.conf";

/// How the app is started when it is not running.
#[derive(Clone)]
pub struct App {
    /// The app's executable.
    pub executable: PathBuf,
    /// Passed to the app as written: a command line, not one argument.
    pub parameters: String,
}

/// What a class is.
pub enum Kind {
    /// An Explorer command.
    Command {
        /// Shown when the app does not answer in time.
        title: String,
    },
    /// A background task.
    Task,
    /// A widget provider.
    Widget,
    /// A preview handler.
    Preview,
    /// A thumbnail provider, served by the DLL.
    Thumbnail,
}

/// One configured COM class.
pub struct Class {
    /// Its class id.
    pub id: GUID,
    /// What it is.
    pub kind: Kind,
}

/// The whole file.
pub struct Config {
    /// How to start the app.
    pub app: App,
    /// The classes, in file order.
    pub classes: Vec<Class>,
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
        [name, id] => Some(Class {
            id: class_id(id)?,
            kind: plain_kind(name)?,
        }),
        _ => None,
    }
}

/// The kinds whose line is only a class id.
fn plain_kind(name: &str) -> Option<Kind> {
    match name {
        "task" => Some(Kind::Task),
        "widget" => Some(Kind::Widget),
        "preview" => Some(Kind::Preview),
        "thumbnail" => Some(Kind::Thumbnail),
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
    /// Reads the file in the folder of `module`, an executable or a DLL.
    pub fn load_beside(module: &Path) -> io::Result<Self> {
        let folder = module.parent().ok_or_else(|| invalid("no folder"))?;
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
    fn reads_widget_preview_and_thumbnail_lines() {
        let text = "app\tapp.exe\t\n\
                    widget\t6109ff8b-f72b-4ac9-9edb-1f112ef1e731\n\
                    preview\t6109ff8b-f72b-4ac9-9edb-1f112ef1e732\r\n\
                    thumbnail\t6109ff8b-f72b-4ac9-9edb-1f112ef1e733\n";
        let config = parse(text, Path::new("C:\\app")).unwrap();
        assert!(matches!(config.classes[0].kind, Kind::Widget));
        assert!(matches!(config.classes[1].kind, Kind::Preview));
        assert!(matches!(config.classes[2].kind, Kind::Thumbnail));
    }

    #[test]
    fn refuses_unknown_lines_and_a_missing_app() {
        assert!(parse("nonsense\n", Path::new(".")).is_err());
        assert!(parse("task\tnot-a-guid\n", Path::new(".")).is_err());
        assert!(parse("", Path::new(".")).is_err());
    }
}
