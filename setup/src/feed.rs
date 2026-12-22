//! `releases.json`: which release to install, and where its zip is.

use crate::error::SetupError;
use serde::Deserialize;
use winui_svelte_launcher::Version;

/// The part of `releases.json` the setup reads.
#[derive(Debug, Deserialize)]
pub(crate) struct Feed {
    releases: Vec<Release>,
}

/// One release of the feed; its zip sits beside `releases.json`.
#[derive(Debug, Clone, PartialEq, Eq, Deserialize)]
pub(crate) struct Release {
    pub(crate) version: String,
    pub(crate) file: String,
    pub(crate) sha256: String,
}

/// The release to install, with its parsed version, which names its folder.
#[derive(Debug)]
pub(crate) struct Chosen {
    pub(crate) version: Version,
    pub(crate) release: Release,
}

pub(crate) fn parse(bytes: &[u8]) -> Result<Feed, SetupError> {
    serde_json::from_slice(bytes).map_err(SetupError::FeedUnreadable)
}

/// The pinned version when there is one, else the newest; a release whose
/// version does not parse is never picked, since it names the install folder.
pub(crate) fn choose(feed: Feed, pinned_version: Option<&str>) -> Result<Chosen, SetupError> {
    let parsed = feed
        .releases
        .into_iter()
        .filter_map(|release| Some((Version::parse(&release.version).ok()?, release)));
    let Some(pinned) = pinned_version else {
        return parsed
            .max_by(|left, right| left.0.cmp(&right.0))
            .map(|(version, release)| Chosen { version, release })
            .ok_or(SetupError::NoRelease);
    };
    let wanted =
        Version::parse(pinned).map_err(|_| SetupError::VersionNotInFeed(pinned.to_owned()))?;
    let mut matching = parsed.filter(|(version, _)| *version == wanted);
    matching
        .next()
        .map(|(version, release)| Chosen { version, release })
        .ok_or_else(|| SetupError::VersionNotInFeed(pinned.to_owned()))
}

/// The feed's folder plus `file`, which must be a plain file name: the feed
/// must not steer the download, or the temporary file, elsewhere.
pub(crate) fn release_url(feed_url: &str, file: &str) -> Result<String, SetupError> {
    let is_plain_name = !file.is_empty()
        && file != "."
        && file != ".."
        && !file.contains(['/', '\\', ':', '?', '#']);
    if !is_plain_name {
        return Err(SetupError::UnsafeFileName(file.to_owned()));
    }
    let folder_end = feed_url.rfind('/').map_or(0, |slash| slash + 1);
    let folder = feed_url.get(..folder_end).unwrap_or_default();
    Ok(format!("{folder}{file}"))
}

#[cfg(test)]
mod tests {
    use super::*;

    const FEED: &str = r#"{"releases":[
        {"version":"0.9.0","file":"example-0.9.0.zip","sha256":"aa","size":1},
        {"version":"0.10.0","file":"example-0.10.0.zip","sha256":"bb","size":2},
        {"version":"garbage","file":"evil.zip","sha256":"cc","size":3},
        {"version":"0.2.0","file":"example-0.2.0.zip","sha256":"dd","size":4}
    ]}"#;

    #[test]
    fn newest_is_by_semver_not_by_text() {
        let release = choose(parse(FEED.as_bytes()).unwrap(), None)
            .unwrap()
            .release;
        assert_eq!(release.version, "0.10.0");
        assert_eq!(release.sha256, "bb");
    }

    #[test]
    fn pinned_picks_that_version() {
        let release = choose(parse(FEED.as_bytes()).unwrap(), Some("0.2.0"))
            .unwrap()
            .release;
        assert_eq!(release.file, "example-0.2.0.zip");
    }

    #[test]
    fn pinned_version_missing_from_the_feed_is_an_error() {
        let result = choose(parse(FEED.as_bytes()).unwrap(), Some("1.0.0"));
        assert!(matches!(result, Err(SetupError::VersionNotInFeed(version)) if version == "1.0.0"));
    }

    #[test]
    fn an_empty_feed_has_no_release() {
        let result = choose(parse(br#"{"releases":[]}"#).unwrap(), None);
        assert!(matches!(result, Err(SetupError::NoRelease)));
    }

    #[test]
    fn a_feed_that_is_not_json_is_unreadable() {
        assert!(matches!(
            parse(b"<html>"),
            Err(SetupError::FeedUnreadable(_))
        ));
    }

    #[test]
    fn release_url_replaces_the_feed_file_name() {
        let url = release_url(
            "https://host/token/example/releases.json",
            "example-1.0.0.zip",
        )
        .unwrap();
        assert_eq!(url, "https://host/token/example/example-1.0.0.zip");
    }

    #[test]
    fn release_url_refuses_paths_and_urls() {
        for file in [
            "../x.zip",
            "a/b.zip",
            "a\\b.zip",
            "https://evil/x.zip",
            "..",
            "",
        ] {
            assert!(
                matches!(
                    release_url("https://host/f/releases.json", file),
                    Err(SetupError::UnsafeFileName(_))
                ),
                "{file}"
            );
        }
    }
}
