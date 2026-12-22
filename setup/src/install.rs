//! The install itself, into the layout of `winui-svelte-launcher`: one
//! `app-x.y.z` folder per version and the launcher in the root.

use crate::error::SetupError;
use crate::feed;
use crate::fetch::{is_hash_match, Fetch, HashingWriter};
use std::fs::{self, File};
use std::io::{BufWriter, Write};
use std::path::{Path, PathBuf};
use std::process::Command;
use winui_svelte_launcher::{app_folder, STAGING_SUFFIX};
use zip::ZipArchive;

const DOWNLOAD_SUFFIX: &str = ".download";

/// What to install, and where.
pub(crate) struct Plan<'a> {
    /// The address of `releases.json`.
    pub(crate) feed_url: &'a str,
    /// The version to install; `None` installs the newest.
    pub(crate) pinned_version: Option<&'a str>,
    /// `%LOCALAPPDATA%\<install folder>`, or the `--root` folder.
    pub(crate) root: &'a Path,
    /// The launcher's file name, in each version folder and in the root.
    pub(crate) launcher_name: &'a str,
}

/// A version unpacked into `<root>\app-<version>`, with the root launcher
/// beside it.
#[derive(Debug)]
pub(crate) struct Installed {
    pub(crate) version: String,
}

/// Removes the downloaded zip however the install ends.
struct TemporaryFile(PathBuf);

impl Drop for TemporaryFile {
    fn drop(&mut self) {
        // Nothing to do when it was never written or is already gone; a
        // leftover is replaced by the next run.
        let _ = fs::remove_file(&self.0);
    }
}

/// Reads the feed, downloads and checks the zip, unpacks it into
/// `<root>\app-<version>` and copies the launcher to the root.
pub(crate) fn install(fetcher: &dyn Fetch, plan: &Plan<'_>) -> Result<Installed, SetupError> {
    let feed = feed::parse(&fetcher.document(plan.feed_url)?)?;
    let feed::Chosen { version, release } = feed::choose(feed, plan.pinned_version)?;
    let zip_url = feed::release_url(plan.feed_url, &release.file)?;
    fs::create_dir_all(plan.root)
        .map_err(|source| SetupError::file_error("create", plan.root, source))?;
    // Beside the version folders, so a second setup or a test never shares it
    let zip = TemporaryFile(plan.root.join(format!("{}{DOWNLOAD_SUFFIX}", release.file)));
    download_checked(fetcher, &zip_url, &zip.0, &release)?;
    let folder = app_folder(plan.root, version);
    unpack(&zip.0, &folder)?;
    copy_launcher(&folder, plan)?;
    Ok(Installed {
        version: release.version,
    })
}

fn download_checked(
    fetcher: &dyn Fetch,
    url: &str,
    destination: &Path,
    release: &feed::Release,
) -> Result<(), SetupError> {
    let file = File::create(destination)
        .map_err(|source| SetupError::file_error("create", destination, source))?;
    let mut writer = HashingWriter::new(BufWriter::new(file));
    fetcher.download(url, &mut writer)?;
    let (hash, mut buffered) = writer.finish();
    buffered
        .flush()
        .map_err(|source| SetupError::file_error("write", destination, source))?;
    if !is_hash_match(&hash, &release.sha256) {
        return Err(SetupError::HashMismatch(release.file.clone()));
    }
    Ok(())
}

fn remove_folder_if_present(folder: &Path) -> Result<(), SetupError> {
    if !folder.exists() {
        return Ok(());
    }
    fs::remove_dir_all(folder).map_err(|source| SetupError::file_error("remove", folder, source))
}

/// Unpacks into `<folder>.staging`, then renames it to `folder`, so a folder of
/// that name is always complete. An earlier copy of the same version is
/// replaced, which repairs it.
pub(crate) fn unpack(zip_path: &Path, folder: &Path) -> Result<(), SetupError> {
    let mut staging_name = folder.as_os_str().to_owned();
    staging_name.push(STAGING_SUFFIX);
    let staging = PathBuf::from(staging_name);
    remove_folder_if_present(folder)?;
    remove_folder_if_present(&staging)?;
    fs::create_dir_all(&staging)
        .map_err(|source| SetupError::file_error("create", &staging, source))?;
    let zip_file =
        File::open(zip_path).map_err(|source| SetupError::file_error("open", zip_path, source))?;
    let mut archive = ZipArchive::new(zip_file).map_err(SetupError::Unpack)?;
    // `extract` refuses entries whose path leaves the staging folder.
    archive.extract(&staging).map_err(SetupError::Unpack)?;
    fs::rename(&staging, folder)
        .map_err(|source| SetupError::file_error("rename", &staging, source))
}

/// The launcher in the root starts the newest version, so the shortcut and
/// the Installed apps entry survive updates.
pub(crate) fn copy_launcher(folder: &Path, plan: &Plan<'_>) -> Result<(), SetupError> {
    let source_launcher = folder.join(plan.launcher_name);
    if !source_launcher.is_file() {
        return Err(SetupError::LauncherMissing(source_launcher));
    }
    let root_launcher = plan.root.join(plan.launcher_name);
    fs::copy(&source_launcher, &root_launcher)
        .map_err(|source| SetupError::file_error("copy the launcher to", &root_launcher, source))?;
    Ok(())
}

/// Runs the root launcher with the app's register arguments (its Installed
/// apps entry and Start menu shortcut), and waits for it.
pub(crate) fn register(plan: &Plan<'_>, arguments: &[&str]) -> Result<(), SetupError> {
    let launcher = plan.root.join(plan.launcher_name);
    let status = Command::new(&launcher)
        .args(arguments)
        .status()
        .map_err(|source| SetupError::file_error("start", &launcher, source))?;
    if !status.success() {
        return Err(SetupError::RegisterFailed(status));
    }
    Ok(())
}

/// Starts the app without waiting for it: it keeps running after the setup
/// has said it is done.
pub(crate) fn start(plan: &Plan<'_>, arguments: &[&str]) -> Result<(), SetupError> {
    let launcher = plan.root.join(plan.launcher_name);
    Command::new(&launcher)
        .args(arguments)
        .spawn()
        .map_err(|source| SetupError::file_error("start", &launcher, source))?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::fetch::HashingWriter;
    use std::io::Cursor;
    use zip::write::SimpleFileOptions;
    use zip::ZipWriter;

    const LAUNCHER_NAME: &str = "example.exe";

    const FEED_URL: &str = "https://feed.test/token/example/releases.json";

    /// A test folder under %TEMP%, removed at the end.
    struct TestFolder(PathBuf);

    impl TestFolder {
        fn new(name: &str) -> Self {
            let path = std::env::temp_dir().join(format!(
                "winui-svelte-setup-test-{}-{name}",
                std::process::id()
            ));
            let _ = fs::remove_dir_all(&path);
            fs::create_dir_all(&path).unwrap();
            Self(path)
        }
    }

    impl Drop for TestFolder {
        fn drop(&mut self) {
            let _ = fs::remove_dir_all(&self.0);
        }
    }

    fn release_zip(launcher_bytes: &[u8]) -> Vec<u8> {
        let mut writer = ZipWriter::new(Cursor::new(Vec::new()));
        let options = SimpleFileOptions::default();
        writer.start_file(LAUNCHER_NAME, options).unwrap();
        writer.write_all(launcher_bytes).unwrap();
        writer.start_file("runtime/node.exe", options).unwrap();
        writer.write_all(b"node").unwrap();
        writer.finish().unwrap().into_inner()
    }

    fn sha256_hex(bytes: &[u8]) -> String {
        let mut writer = HashingWriter::new(Vec::new());
        writer.write_all(bytes).unwrap();
        writer.finish().0
    }

    struct FakeFetcher {
        feed: String,
        zip: Vec<u8>,
    }

    impl Fetch for FakeFetcher {
        fn document(&self, url: &str) -> Result<Vec<u8>, SetupError> {
            assert_eq!(url, FEED_URL);
            Ok(self.feed.clone().into_bytes())
        }

        fn download(&self, url: &str, sink: &mut dyn Write) -> Result<(), SetupError> {
            assert_eq!(url, "https://feed.test/token/example/example-1.2.0.zip");
            sink.write_all(&self.zip).unwrap();
            Ok(())
        }
    }

    fn fake(zip: Vec<u8>, sha256: &str) -> FakeFetcher {
        let feed = format!(
            r#"{{"releases":[{{"version":"1.2.0","file":"example-1.2.0.zip","sha256":"{sha256}","size":1}},
                {{"version":"1.1.0","file":"example-1.1.0.zip","sha256":"00","size":1}}]}}"#
        );
        FakeFetcher { feed, zip }
    }

    #[test]
    fn installs_the_newest_release_into_its_version_folder() {
        let root = TestFolder::new("install");
        let zip = release_zip(b"launcher");
        let fetcher = fake(zip.clone(), &sha256_hex(&zip).to_uppercase());
        let plan = Plan {
            feed_url: FEED_URL,
            pinned_version: None,
            root: &root.0,
            launcher_name: LAUNCHER_NAME,
        };
        let installed = install(&fetcher, &plan).unwrap();
        assert_eq!(installed.version, "1.2.0");
        assert_eq!(fs::read(root.0.join("example.exe")).unwrap(), b"launcher");
        assert_eq!(
            fs::read(root.0.join("app-1.2.0/runtime/node.exe")).unwrap(),
            b"node"
        );
        assert!(!root.0.join("app-1.2.0.staging").exists());
        assert!(!root.0.join("example-1.2.0.zip.download").exists());
    }

    #[test]
    fn a_zip_that_does_not_match_the_feed_is_not_unpacked() {
        let root = TestFolder::new("mismatch");
        let fetcher = fake(release_zip(b"launcher"), &"0".repeat(64));
        let plan = Plan {
            feed_url: FEED_URL,
            pinned_version: Some("1.2.0"),
            root: &root.0,
            launcher_name: LAUNCHER_NAME,
        };
        let result = install(&fetcher, &plan);
        assert!(
            matches!(result, Err(SetupError::HashMismatch(file)) if file == "example-1.2.0.zip")
        );
        assert!(!root.0.join("app-1.2.0").exists());
    }

    #[test]
    fn unpack_replaces_an_earlier_copy_and_a_stale_staging_folder() {
        let root = TestFolder::new("replace");
        let folder = root.0.join("app-1.0.0");
        fs::create_dir_all(&folder).unwrap();
        fs::write(folder.join("stale.txt"), b"old").unwrap();
        fs::create_dir_all(root.0.join("app-1.0.0.staging")).unwrap();
        let zip_path = root.0.join("release.zip");
        fs::write(&zip_path, release_zip(b"new")).unwrap();
        unpack(&zip_path, &folder).unwrap();
        assert!(!folder.join("stale.txt").exists());
        assert_eq!(fs::read(folder.join("example.exe")).unwrap(), b"new");
        assert!(!root.0.join("app-1.0.0.staging").exists());
    }

    #[test]
    fn a_release_without_a_launcher_is_an_error() {
        let root = TestFolder::new("no-launcher");
        let plan = Plan {
            feed_url: FEED_URL,
            pinned_version: None,
            root: &root.0,
            launcher_name: LAUNCHER_NAME,
        };
        let result = copy_launcher(&root.0, &plan);
        assert!(matches!(result, Err(SetupError::LauncherMissing(_))));
    }
}
