//! Downloads over HTTPS (Schannel, with the certificates Windows trusts),
//! behind a trait so the install flow is tested without a
//! network.

use crate::error::SetupError;
use sha2::{Digest, Sha256};
use std::fmt::Write as _;
use std::io::{self, Write};
use ureq::tls::{RootCerts, TlsConfig, TlsProvider};
use ureq::Agent;

const CACHE_CONTROL: &str = "Cache-Control";
/// The feed must be the live one, never a cached copy.
const NO_CACHE: &str = "no-cache";

/// Where the install flow gets the feed and the zip from.
pub(crate) trait Fetch {
    /// The whole body of a small document (`releases.json`).
    fn document(&self, url: &str) -> Result<Vec<u8>, SetupError>;
    /// Streams a large body (a release's zip) into `sink`.
    fn download(&self, url: &str, sink: &mut dyn Write) -> Result<(), SetupError>;
}

pub(crate) struct HttpFetcher {
    agent: Agent,
}

impl HttpFetcher {
    pub(crate) fn new() -> Self {
        let tls = TlsConfig::builder()
            .provider(TlsProvider::NativeTls)
            .root_certs(RootCerts::PlatformVerifier)
            .build();
        let agent = Agent::config_builder().tls_config(tls).build().new_agent();
        Self { agent }
    }

    fn network_error(url: &str, source: ureq::Error) -> SetupError {
        SetupError::Network {
            url: url.to_owned(),
            source: Box::new(source),
        }
    }
}

impl Fetch for HttpFetcher {
    fn document(&self, url: &str) -> Result<Vec<u8>, SetupError> {
        let response = self
            .agent
            .get(url)
            .header(CACHE_CONTROL, NO_CACHE)
            .call()
            .map_err(|source| Self::network_error(url, source))?;
        response
            .into_body()
            .read_to_vec()
            .map_err(|source| Self::network_error(url, source))
    }

    fn download(&self, url: &str, sink: &mut dyn Write) -> Result<(), SetupError> {
        let response = self
            .agent
            .get(url)
            .call()
            .map_err(|source| Self::network_error(url, source))?;
        let mut reader = response.into_body().into_reader();
        io::copy(&mut reader, sink).map_err(|source| SetupError::Network {
            url: url.to_owned(),
            source: Box::new(ureq::Error::Io(source)),
        })?;
        Ok(())
    }
}

/// Passes bytes on to `inner` and hashes them on the way, so the zip is
/// read once.
pub(crate) struct HashingWriter<W> {
    inner: W,
    hasher: Sha256,
}

impl<W: Write> HashingWriter<W> {
    pub(crate) fn new(inner: W) -> Self {
        Self {
            inner,
            hasher: Sha256::new(),
        }
    }

    /// The lowercase hex SHA-256 of everything written, and the inner writer.
    pub(crate) fn finish(self) -> (String, W) {
        (to_hex(&self.hasher.finalize()), self.inner)
    }
}

impl<W: Write> Write for HashingWriter<W> {
    fn write(&mut self, buffer: &[u8]) -> io::Result<usize> {
        let written = self.inner.write(buffer)?;
        let accepted = buffer.get(..written).unwrap_or_default();
        self.hasher.update(accepted);
        Ok(written)
    }

    fn flush(&mut self) -> io::Result<()> {
        self.inner.flush()
    }
}

fn to_hex(bytes: &[u8]) -> String {
    bytes
        .iter()
        .fold(String::with_capacity(bytes.len() * 2), |mut text, byte| {
            // Writing into a String cannot fail.
            let _ = write!(text, "{byte:02x}");
            text
        })
}

/// The feed writes the hash in either case.
pub(crate) fn is_hash_match(actual_hex: &str, expected_hex: &str) -> bool {
    actual_hex.eq_ignore_ascii_case(expected_hex.trim())
}

#[cfg(test)]
mod tests {
    use super::*;

    /// SHA-256 of "abc", from FIPS 180-2.
    const ABC_SHA256: &str = "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad";

    #[test]
    fn hashing_writer_hashes_and_passes_the_bytes_on() {
        let mut writer = HashingWriter::new(Vec::new());
        writer.write_all(b"ab").unwrap();
        writer.write_all(b"c").unwrap();
        let (hash, bytes) = writer.finish();
        assert_eq!(hash, ABC_SHA256);
        assert_eq!(bytes, b"abc");
    }

    #[test]
    fn hash_match_ignores_case_and_whitespace_but_not_content() {
        assert!(is_hash_match(ABC_SHA256, &ABC_SHA256.to_uppercase()));
        assert!(is_hash_match(ABC_SHA256, &format!(" {ABC_SHA256}\n")));
        assert!(!is_hash_match(ABC_SHA256, &ABC_SHA256.replace('b', "c")));
    }
}
