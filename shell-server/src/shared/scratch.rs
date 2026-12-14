//! A handler's input and output files in the temporary folder, removed with it.
//! The shell gives a stream; the app reads and writes files.
use std::fs::{self, File, OpenOptions};
use std::io::{self, Write};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU32, Ordering};
use std::time::{SystemTime, UNIX_EPOCH};

use windows::Win32::Foundation::E_FAIL;
use windows::Win32::System::Com::{CoTaskMemFree, IStream, STATFLAG_DEFAULT, STATSTG};

const CHUNK_BYTES: usize = 64 * 1024;
const MAXIMUM_EXTENSION_CHARACTERS: usize = 16;

static NEXT: AtomicU32 = AtomicU32::new(0);

/// The two files of one request.
pub struct Scratch {
    input: PathBuf,
    output: PathBuf,
}

impl Drop for Scratch {
    fn drop(&mut self) {
        // The app may never have written the output: nothing to report either way
        drop(fs::remove_file(&self.input));
        drop(fs::remove_file(&self.output));
    }
}

/// The extension of `name`, when it is safe to put in a file name.
fn extension(name: &str) -> Option<&str> {
    let (_, extension) = name.rsplit_once('.')?;
    let is_short = (1..=MAXIMUM_EXTENSION_CHARACTERS).contains(&extension.len());
    let is_plain = extension.bytes().all(|byte| byte.is_ascii_alphanumeric());
    (is_short && is_plain).then_some(extension)
}

/// The file name the stream reports, so the app can tell the type apart.
fn stream_name(stream: &IStream) -> Option<String> {
    let mut status = STATSTG::default();
    // SAFETY: `status` is writable for one `STATSTG`
    unsafe { stream.Stat(&raw mut status, STATFLAG_DEFAULT) }.ok()?;
    if status.pwcsName.is_null() {
        return None;
    }

    // SAFETY: the stream returned a nul-terminated string
    let name = unsafe { status.pwcsName.to_string() };
    // SAFETY: the stream allocated the name for the caller to free, once
    unsafe { CoTaskMemFree(Some(status.pwcsName.0.cast())) };
    name.ok()
}

fn failed<E>(_: E) -> windows::core::Error {
    E_FAIL.into()
}

fn copy(stream: &IStream, file: &mut File, limit: u64) -> windows::core::Result<()> {
    let mut chunk = vec![0_u8; CHUNK_BYTES];
    let capacity = u32::try_from(chunk.len())?;
    let mut total = 0_u64;
    loop {
        let mut read = 0;
        // SAFETY: `chunk` is writable for `capacity` bytes and `read` receives the count
        unsafe { stream.Read(chunk.as_mut_ptr().cast(), capacity, Some(&raw mut read)) }.ok()?;
        let is_end = read == 0;
        if is_end {
            return Ok(());
        }

        total += u64::from(read);
        let is_over_limit = total > limit;
        if is_over_limit {
            return Err(E_FAIL.into());
        }

        let bytes = chunk.get(..usize::try_from(read)?).ok_or(E_FAIL)?;
        file.write_all(bytes).map_err(failed)?;
    }
}

/// A new file name no other request of this process or another uses.
fn stem() -> io::Result<String> {
    let time = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_err(io::Error::other)?
        .as_nanos();
    let (process, next) = (std::process::id(), NEXT.fetch_add(1, Ordering::Relaxed));
    Ok(format!("winui-svelte-shell-{process}-{time}-{next}"))
}

impl Scratch {
    /// Copies `stream`, at most `limit` bytes of it (a larger one fails).
    pub fn copy_of(stream: &IStream, limit: u64) -> windows::core::Result<Self> {
        let stem = std::env::temp_dir().join(stem().map_err(failed)?);
        let name = stream_name(stream);
        let extension = name.as_deref().and_then(extension).unwrap_or("in");
        let scratch = Self {
            input: stem.with_extension(extension),
            output: stem.with_extension("out.png"),
        };
        let mut file = OpenOptions::new()
            .write(true)
            .create_new(true)
            .open(&scratch.input)
            .map_err(failed)?;
        copy(stream, &mut file, limit)?;
        Ok(scratch)
    }

    /// Where the app writes its answer.
    pub fn output(&self) -> &Path {
        &self.output
    }

    /// `verb<TAB>input<TAB>output`, the start of a request.
    pub fn request(&self, verb: &str) -> String {
        let [input, output] = [&self.input, &self.output].map(|path| path.to_string_lossy());
        format!("{verb}\t{input}\t{output}")
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn keeps_only_a_plain_extension() {
        assert_eq!(extension("a.b.md"), Some("md"));
        assert_eq!(extension("noextension"), None);
        assert_eq!(extension("a.\\..\\x"), None);
        assert_eq!(extension("a."), None);
    }

    #[test]
    fn request_lists_both_paths() {
        let scratch = Scratch {
            input: PathBuf::from("C:\\t\\a.md"),
            output: PathBuf::from("C:\\t\\a.out.png"),
        };
        assert_eq!(
            scratch.request("preview"),
            "preview\tC:\\t\\a.md\tC:\\t\\a.out.png"
        );
    }
}
