//! The one-click setup of a winui-svelte app's per-user install: it reads the
//! update feed, downloads a release's zip, checks its SHA-256, unpacks it into
//! `%LOCALAPPDATA%\<install folder>\app-x.y.z` (the layout of
//! `winui-svelte-launcher`), copies the launcher to the root, runs the
//! launcher's register command, then starts the app.
//!
//! An app's setup exe is a few lines: describe it in a [`SetupApp`] and call
//! [`run`] with [`embedded!`], which compiles in the feed address and, for a
//! per-version build, the version, so the exe takes no input; `--root <folder>`
//! installs somewhere else. `buildSetupExes` of `winui-svelte/updater` sets
//! both when it builds the exes.

mod dialog;
mod error;
mod feed;
mod fetch;
mod install;

use error::SetupError;
use std::path::PathBuf;
use std::process::ExitCode;

const ROOT_SWITCH: &str = "--root";
const LOCAL_APP_DATA: &str = "LOCALAPPDATA";

/// What one app's setup installs, and how it registers and starts it.
#[derive(Debug, Clone, Copy)]
pub struct SetupApp {
    /// The name the message boxes give the app.
    pub product_name: &'static str,
    /// The install root's folder under `%LOCALAPPDATA%`.
    pub install_folder: &'static str,
    /// The launcher's file name, in each version folder and in the root.
    pub launcher_name: &'static str,
    /// What the root launcher is run with to register the install (the
    /// Installed apps entry, the shortcut); the setup waits for it.
    pub register_arguments: &'static [&'static str],
    /// What the root launcher is run with afterwards, without waiting; `None`
    /// leaves the app to the user.
    pub start_arguments: Option<&'static [&'static str]>,
}

/// What the build compiled into the exe; read it with [`embedded!`].
#[derive(Debug, Clone, Copy)]
pub struct Embedded {
    feed_url: Option<&'static str>,
    pinned_version: Option<&'static str>,
}

impl Embedded {
    /// Treats an empty variable as unset.
    #[must_use]
    pub const fn new(feed_url: Option<&'static str>, pinned_version: Option<&'static str>) -> Self {
        Self {
            feed_url: non_empty(feed_url),
            pinned_version: non_empty(pinned_version),
        }
    }
}

const fn non_empty(value: Option<&'static str>) -> Option<&'static str> {
    match value {
        Some(text) if !text.is_empty() => Some(text),
        _ => None,
    }
}

/// The feed address and pinned version the build set, read in the app's own
/// crate so Cargo rebuilds the exe whenever either changes:
/// `WINUI_SVELTE_SETUP_FEED_URL` (the `releases.json` URL) and
/// `WINUI_SVELTE_SETUP_VERSION` (unset or empty: the newest release).
#[macro_export]
macro_rules! embedded {
    () => {
        $crate::Embedded::new(
            option_env!("WINUI_SVELTE_SETUP_FEED_URL"),
            option_env!("WINUI_SVELTE_SETUP_VERSION"),
        )
    };
}

/// `--root <folder>` when given, else `%LOCALAPPDATA%\<install folder>`.
fn install_root(app: &SetupApp, arguments: &[String]) -> Result<PathBuf, SetupError> {
    let switch_position = arguments
        .iter()
        .position(|argument| argument == ROOT_SWITCH);
    if let Some(position) = switch_position {
        let folder = arguments.get(position + 1).ok_or(SetupError::RootMissing)?;
        return Ok(PathBuf::from(folder));
    }
    let local_app_data = std::env::var_os(LOCAL_APP_DATA).ok_or(SetupError::RootMissing)?;
    Ok(PathBuf::from(local_app_data).join(app.install_folder))
}

fn install_and_start(app: &SetupApp, embedded: Embedded) -> Result<String, SetupError> {
    let arguments: Vec<String> = std::env::args().skip(1).collect();
    let root = install_root(app, &arguments)?;
    let feed_url = embedded.feed_url.ok_or(SetupError::NoFeedUrl)?;
    let _progress = dialog::Progress::show(app.product_name, embedded.pinned_version);
    let fetcher = fetch::HttpFetcher::new();
    let plan = install::Plan {
        feed_url,
        pinned_version: embedded.pinned_version,
        root: &root,
        launcher_name: app.launcher_name,
    };
    let installed = install::install(&fetcher, &plan)?;
    install::register(&plan, app.register_arguments)?;
    if let Some(start_arguments) = app.start_arguments {
        install::start(&plan, start_arguments)?;
    }
    Ok(installed.version)
}

/// Installs the app, tells the user how it went in a message box, and answers
/// the process exit code.
pub fn run(app: &SetupApp, embedded: Embedded) -> ExitCode {
    match install_and_start(app, embedded) {
        Ok(version) => {
            dialog::show_installed(app.product_name, &version);
            ExitCode::SUCCESS
        }
        Err(error) => {
            dialog::show_error(app.product_name, &error);
            ExitCode::FAILURE
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const APP: SetupApp = SetupApp {
        product_name: "Example",
        install_folder: "Example",
        launcher_name: "example.exe",
        register_arguments: &["--install"],
        start_arguments: None,
    };

    fn strings(values: &[&str]) -> Vec<String> {
        values.iter().map(ToString::to_string).collect()
    }

    #[test]
    fn root_switch_picks_the_folder() {
        let root = install_root(&APP, &strings(&["--root", "C:/temp/any"])).unwrap();
        assert_eq!(root, PathBuf::from("C:/temp/any"));
    }

    #[test]
    fn root_switch_without_a_folder_is_an_error() {
        assert!(matches!(
            install_root(&APP, &strings(&["--root"])),
            Err(SetupError::RootMissing)
        ));
    }

    #[test]
    fn the_build_helper_sets_the_variables_embedded_reads() {
        let helper = include_str!("../../src/updater/release/setup-exe.ts");
        assert!(helper.contains(r#"FEED_URL: "WINUI_SVELTE_SETUP_FEED_URL""#));
        assert!(helper.contains(r#"VERSION: "WINUI_SVELTE_SETUP_VERSION""#));
    }

    #[test]
    fn an_empty_variable_counts_as_unset() {
        let embedded = Embedded::new(Some(""), Some("1.2.3"));
        assert_eq!(embedded.feed_url, None);
        assert_eq!(embedded.pinned_version, Some("1.2.3"));
    }
}
