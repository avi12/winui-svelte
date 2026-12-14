use crate::application::Application;
use crate::launch::Launcher;
use crate::layout::{app_folder, mark_bad, runnable_versions};
use crate::lifecycle::{run_hook, LaunchFlags, LifecycleEvent};
use crate::protocol;
use crate::system::lock::InstallLock;
use crate::system::process::{ensure_exited, ExitOutcome};
use crate::version::Version;
use std::io;
use std::process::Child;
use std::thread::sleep;
use std::time::{Duration, Instant};

const POLL_INTERVAL: Duration = Duration::from_millis(50);

/// The switch a running app gives its root launcher to be replaced, followed by
/// its own pid and the arguments the new version starts with; the TypeScript
/// `Updater.restart` sends it
pub const APPLY_SWITCH: &str = protocol::LAUNCHER_SWITCH_APPLY;

/// What an update hands the launcher once the new version is unpacked
#[derive(Debug, Clone, Default)]
pub struct ApplyRequest<'a> {
    /// The running app to replace; the launcher waits for it, asks it to end,
    /// then kills it
    pub parent_pid: Option<u32>,
    /// Passed through to the version that starts
    pub arguments: &'a [String],
    /// Run the `Updated` and `Obsolete` hooks around the swap
    pub should_run_hooks: bool,
}

impl<'a> ApplyRequest<'a> {
    /// Reads `--apply <pid> [arguments...]` from a command line; None for
    /// anything else. The `Updated` and `Obsolete` hooks run around the swap
    pub fn parse(arguments: &'a [String]) -> Option<Self> {
        let [switch, pid, rest @ ..] = arguments else {
            return None;
        };
        let is_other_switch = switch != APPLY_SWITCH;
        if is_other_switch {
            return None;
        }
        Some(Self {
            parent_pid: pid.parse().ok(),
            arguments: rest,
            should_run_hooks: true,
        })
    }
}

/// How applying an update ended
#[derive(Debug)]
pub enum ApplyOutcome {
    /// The newest version started
    Started {
        /// The version that runs
        version: Version,
        /// The process that was started
        child: Child,
        /// How the process this launcher replaced ended, when there was one
        exit: Option<ExitOutcome>,
    },
    /// The newest version failed to start: it is marked bad and `restored`,
    /// the one before it, runs instead
    RolledBack {
        /// The version that failed to start
        failed: Version,
        /// The version that runs instead
        restored: Version,
        /// The process that was started from `restored`
        child: Child,
    },
}

/// A start counts when the child is still running after the timeout, or ended
/// with success (a hand-over stub ends at once)
fn has_started(child: &mut Child, timeout: Duration) -> io::Result<bool> {
    let started = Instant::now();
    loop {
        let is_expired = started.elapsed() >= timeout;
        if is_expired {
            break;
        }
        if let Some(status) = child.try_wait()? {
            return Ok(status.success());
        }
        sleep(POLL_INTERVAL);
    }
    Ok(true)
}

impl<A: Application> Launcher<A> {
    /// Replaces the running app with the newest unpacked version, under the
    /// install lock: waits for `parent_pid` to end, starts the newest version
    /// and, when that fails within `startup_timeout`, marks its folder bad and
    /// starts the version before it. Both starts carry the restarted flag
    pub fn apply(&self, request: &ApplyRequest<'_>) -> io::Result<ApplyOutcome> {
        let _lock = InstallLock::acquire(&self.root).map_err(io::Error::other)?;
        let exit = request
            .parent_pid
            .map(|pid| ensure_exited(pid, self.exit_policy, || self.application.request_exit(pid)));
        let versions = runnable_versions(&self.root, self.application.executable_name());
        let Some(&newest) = versions.first() else {
            return Err(io::Error::new(
                io::ErrorKind::NotFound,
                "no version to start",
            ));
        };
        let previous = versions.get(1).copied();
        if request.should_run_hooks {
            self.run_update_hooks(newest, previous);
        }
        let flags = LaunchFlags {
            is_first_run: false,
            is_restarted: true,
        };
        let mut child = self.spawn(newest, request.arguments, flags)?;
        let is_started = has_started(&mut child, self.startup_timeout).unwrap_or(false);
        if is_started {
            return Ok(ApplyOutcome::Started {
                version: newest,
                child,
                exit,
            });
        }
        let _ = mark_bad(&app_folder(&self.root, newest));
        let Some(restored) = previous else {
            return Err(io::Error::other(format!(
                "version {newest} failed to start and there is no earlier one"
            )));
        };
        let child = self.spawn(restored, request.arguments, flags)?;
        Ok(ApplyOutcome::RolledBack {
            failed: newest,
            restored,
            child,
        })
    }

    fn run_update_hooks(&self, newest: Version, previous: Option<Version>) {
        let executable = self.application.executable_name();
        let steps = [
            Some((newest, LifecycleEvent::Updated)),
            previous.map(|version| (version, LifecycleEvent::Obsolete)),
        ];
        for (version, event) in steps.into_iter().flatten() {
            let path = app_folder(&self.root, version).join(executable);
            // A hook that fails or hangs must not stop the update
            let _ = run_hook(&path, event, &newest, self.hook_timeout);
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::layout::is_bad;

    const FAST_STARTUP_SECONDS: u64 = 20;
    const SHORT_STARTUP_MILLIS: u64 = 300;
    const PING_COUNT: &str = "4";
    use crate::test_support::{version_folder, TempDir};

    struct Plain;

    impl Application for Plain {
        fn executable_name(&self) -> &'static str {
            "app.exe"
        }
    }

    // cmd.exe stands in for the app: it exits 1 where fail.flag sits in its
    // folder (the working directory) and 0 otherwise
    fn exit_by_flag() -> ApplyRequest<'static> {
        static ARGUMENTS: std::sync::LazyLock<Vec<String>> = std::sync::LazyLock::new(|| {
            ["/c", "if", "exist", "fail.flag", "exit", "1"]
                .map(ToString::to_string)
                .to_vec()
        });
        ApplyRequest {
            arguments: &ARGUMENTS,
            ..ApplyRequest::default()
        }
    }

    fn fast(temp: &TempDir) -> Launcher<Plain> {
        let mut launcher = Launcher::new(Plain, temp.path().to_path_buf());
        launcher.startup_timeout = Duration::from_secs(FAST_STARTUP_SECONDS);
        launcher
    }

    #[test]
    fn parses_the_apply_switch() {
        let arguments = ["--apply", "42", "--tray"].map(ToString::to_string);
        let request = ApplyRequest::parse(&arguments).unwrap();
        assert_eq!(request.parent_pid, Some(42));
        assert_eq!(request.arguments, ["--tray"]);
        assert!(request.should_run_hooks);
        assert!(ApplyRequest::parse(&["--tray".to_string()]).is_none());
    }

    #[test]
    fn parse_borrows_its_input_instead_of_copying() {
        let arguments = ["--apply", "42", "--tray"].map(ToString::to_string);
        let request = ApplyRequest::parse(&arguments).unwrap();
        assert!(std::ptr::eq(
            request.arguments.as_ptr(),
            arguments[2..].as_ptr()
        ));
    }

    #[test]
    fn starts_the_newest_version() {
        let temp = TempDir::new();
        version_folder(temp.path(), "1.0.0", "app.exe");
        version_folder(temp.path(), "1.1.0", "app.exe");
        let outcome = fast(&temp).apply(&exit_by_flag()).unwrap();
        assert!(
            matches!(outcome, ApplyOutcome::Started { version, .. } if version == Version::new(1, 1, 0))
        );
    }

    #[test]
    fn a_new_version_that_fails_is_marked_bad_and_the_previous_one_runs() {
        let temp = TempDir::new();
        let previous = version_folder(temp.path(), "1.0.0", "app.exe");
        let broken = version_folder(temp.path(), "1.1.0", "app.exe");
        std::fs::write(broken.join("fail.flag"), "").unwrap();
        let launcher = fast(&temp);
        let outcome = launcher.apply(&exit_by_flag()).unwrap();
        let ApplyOutcome::RolledBack {
            failed,
            restored,
            mut child,
        } = outcome
        else {
            panic!("expected a rollback");
        };
        assert_eq!(
            (failed, restored),
            (Version::new(1, 1, 0), Version::new(1, 0, 0))
        );
        assert!(child.wait().unwrap().success());
        assert!(is_bad(&broken) && !is_bad(&previous));
        let again = launcher.apply(&exit_by_flag()).unwrap();
        assert!(
            matches!(again, ApplyOutcome::Started { version, .. } if version == Version::new(1, 0, 0))
        );
    }

    #[test]
    fn a_failure_with_no_earlier_version_is_an_error() {
        let temp = TempDir::new();
        let only = version_folder(temp.path(), "1.0.0", "app.exe");
        std::fs::write(only.join("fail.flag"), "").unwrap();
        assert!(fast(&temp).apply(&exit_by_flag()).is_err());
        assert!(is_bad(&only));
    }

    #[test]
    fn a_version_still_running_after_the_timeout_counts_as_started() {
        let temp = TempDir::new();
        version_folder(temp.path(), "1.0.0", "app.exe");
        let mut launcher = Launcher::new(Plain, temp.path().to_path_buf());
        launcher.startup_timeout = Duration::from_millis(SHORT_STARTUP_MILLIS);
        let arguments = ["/c", "ping", "-n", PING_COUNT, "127.0.0.1"].map(ToString::to_string);
        let request = ApplyRequest {
            arguments: &arguments,
            ..ApplyRequest::default()
        };
        let ApplyOutcome::Started { mut child, .. } = launcher.apply(&request).unwrap() else {
            panic!("expected a start");
        };
        let _ = child.kill();
        let _ = child.wait();
    }

    #[test]
    fn waits_for_the_parent_before_starting() {
        let temp = TempDir::new();
        version_folder(temp.path(), "1.0.0", "app.exe");
        let mut parent = std::process::Command::new("ping")
            .args(["-n", "2", "127.0.0.1"])
            .stdout(std::process::Stdio::null())
            .spawn()
            .unwrap();
        let request = ApplyRequest {
            parent_pid: Some(parent.id()),
            ..exit_by_flag()
        };
        let outcome = fast(&temp).apply(&request).unwrap();
        let _ = parent.wait();
        assert!(matches!(
            outcome,
            ApplyOutcome::Started {
                exit: Some(ExitOutcome::ExitedOnItsOwn),
                ..
            }
        ));
    }

    #[test]
    fn the_same_process_holding_the_lock_does_not_block_itself() {
        let temp = TempDir::new();
        version_folder(temp.path(), "1.0.0", "app.exe");
        let _held = InstallLock::acquire(temp.path()).unwrap();
        let result = fast(&temp).apply(&exit_by_flag());
        assert!(result.is_ok());
    }
}
