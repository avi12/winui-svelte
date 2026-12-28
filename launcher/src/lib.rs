//! The per-user install that winui-svelte's `Updater` and `createRelease`
//! speak: one install root holding a stable launcher and one `app-x.y.z`
//! folder per version. This crate is the Rust half of it, so an app's launcher
//! is a few lines: implement [`Application`] and call [`Launcher`].

mod application;
mod apply;
mod launch;
mod layout;
mod lifecycle;
pub mod protocol;
mod system;
#[cfg(test)]
mod test_support;
mod version;

pub use application::Application;
pub use apply::{ApplyOutcome, ApplyRequest, APPLY_SWITCH};
pub use launch::Launcher;
pub use layout::{
    app_folder, install_root_of, installed_versions, is_bad, mark_bad, newest_runnable, BAD_MARKER,
    PACKAGES_FOLDER, STAGING_SUFFIX,
};
pub use lifecycle::{dispatch, run_hook, LaunchFlags, LifecycleEvent};
pub use system::lock::{InstallLock, LockError, LOCK_FILE};
pub use system::process::{ensure_exited, is_alive, terminate, ExitOutcome, ExitPolicy};
pub use system::retry::{
    is_locked, remove_directory_all_with_retry, rename_with_retry, retry, Backoff,
};
pub use version::{Version, VersionError};

pub use protocol::{
    ENV_APP_DIRECTORY as APP_DIRECTORY_ENV, ENV_FIRST_RUN as FIRST_RUN_ENV,
    ENV_INSTALL_ROOT as INSTALL_ROOT_ENV, ENV_RESTARTED as RESTARTED_ENV,
};
