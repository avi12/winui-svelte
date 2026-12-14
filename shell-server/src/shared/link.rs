//! One class's way to the app: its pipe, and starting the app when it is closed.
use std::io;
use std::os::windows::process::CommandExt;
use std::process::Command;
use std::sync::{Mutex, PoisonError};
use std::thread;
use std::time::{Duration, Instant};
use windows::Win32::System::Threading::CREATE_NO_WINDOW;

use windows::core::GUID;

use crate::shared::config::App;
use crate::shared::pipe;

/// Explorer asks for a title on its own thread: a busy app gets the configured one.
const QUERY_WAIT: Duration = Duration::from_millis(150);
const START_WAIT: Duration = Duration::from_secs(20);
/// A pipe that does not exist yet cannot be waited for.
const START_RETRY: Duration = Duration::from_millis(50);

/// One start at a time, however many requests found the app closed.
static STARTING: Mutex<()> = Mutex::new(());

/// A class's pipe and the app behind it.
#[derive(Clone)]
pub struct Link {
    pipe: String,
    user: String,
    app: App,
}

impl Link {
    /// The link of the class `id` for the user `user` (a SID).
    pub fn new(id: GUID, user: &str, app: App) -> Self {
        let id = format!("{id:?}").to_ascii_lowercase();
        Self {
            pipe: format!(r"\\.\pipe\winui-svelte-shell-{id}-{user}"),
            user: user.to_owned(),
            app,
        }
    }

    /// Asks the running app; never starts it.
    pub fn query(&self, request: &str) -> io::Result<String> {
        pipe::ask(&self.pipe, &self.user, request, QUERY_WAIT)
    }

    /// Tells the running app something not worth starting it for.
    pub fn tell(&self, request: &str, wait: Duration) -> io::Result<String> {
        pipe::ask(&self.pipe, &self.user, request, wait)
    }

    /// Delivers to the app, starting it first when it is not listening.
    pub fn deliver(&self, request: &str, wait: Duration) -> io::Result<String> {
        let first = pipe::ask(&self.pipe, &self.user, request, wait);
        if !matches!(&first, Err(error) if error.kind() == io::ErrorKind::NotFound) {
            return first;
        }

        let _starting = STARTING.lock().unwrap_or_else(PoisonError::into_inner);
        let mut is_started = false;
        let deadline = Instant::now() + START_WAIT;
        loop {
            let reply = pipe::ask(&self.pipe, &self.user, request, wait);
            let is_absent = matches!(&reply, Err(error) if error.kind() == io::ErrorKind::NotFound);
            let should_return = !is_absent || Instant::now() >= deadline;
            if should_return {
                return reply;
            }

            if !is_started {
                self.start()?;
                is_started = true;
            }
            thread::sleep(START_RETRY);
        }
    }

    fn start(&self) -> io::Result<()> {
        let mut command = Command::new(&self.app.executable);
        command.raw_arg(&self.app.parameters);
        // This process has no console: a console app would otherwise open one
        command.creation_flags(CREATE_NO_WINDOW.0);
        if let Some(folder) = self.app.executable.parent() {
            command.current_dir(folder);
        }
        command.spawn().map(drop)
    }
}
