//! One request line, one reply line, with a bounded wait, to a pipe whose server
//! runs as this user.
use std::fs::{File, OpenOptions};
use std::io::{self, BufRead, BufReader, Read, Write};
use std::os::windows::fs::OpenOptionsExt;
use std::os::windows::io::AsRawHandle;
use std::sync::mpsc;
use std::thread;
use std::time::Duration;

use windows::core::PWSTR;
use windows::Win32::Foundation::{CloseHandle, LocalFree, HANDLE, HLOCAL};
use windows::Win32::Security::Authorization::ConvertSidToStringSidW;
use windows::Win32::Security::{GetTokenInformation, TokenUser, TOKEN_QUERY, TOKEN_USER};
use windows::Win32::System::Pipes::GetNamedPipeServerProcessId;
use windows::Win32::System::Threading::{
    GetCurrentProcess, OpenProcess, OpenProcessToken, PROCESS_QUERY_LIMITED_INFORMATION,
};

/// The pipe's server may learn who is asking, never act as them.
const SECURITY_IDENTIFICATION: u32 = 0x0001_0000;
const MAXIMUM_REPLY_BYTES: u64 = 4096;
/// Every instance of the pipe is taken for the moment.
const ERROR_PIPE_BUSY: i32 = 231;
const BUSY_RETRIES: u32 = 100;
const BUSY_PAUSE: Duration = Duration::from_millis(10);
/// `TOKEN_USER` and the largest SID, in pointer-aligned words.
const TOKEN_WORDS: usize = 16;

/// A handle closed when dropped.
struct Owned(HANDLE);

impl Drop for Owned {
    fn drop(&mut self) {
        // SAFETY: the handle is owned by this value and closed once
        if let Err(error) = unsafe { CloseHandle(self.0) } {
            debug_assert!(false, "CloseHandle: {error}");
        }
    }
}

/// The user SID of a process, as `S-1-...`.
fn user_sid(process: HANDLE) -> windows::core::Result<String> {
    let mut token = HANDLE::default();
    // SAFETY: `process` is a live process handle and `token` receives a new one
    unsafe { OpenProcessToken(process, TOKEN_QUERY, &raw mut token) }?;
    let token = Owned(token);
    let mut buffer = [0_u64; TOKEN_WORDS];
    let capacity = u32::try_from(size_of_val(&buffer))?;
    let mut length = 0;
    // SAFETY: `buffer` is writable for `capacity` bytes and aligned for `TOKEN_USER`
    unsafe {
        GetTokenInformation(
            token.0,
            TokenUser,
            Some(buffer.as_mut_ptr().cast()),
            capacity,
            &raw mut length,
        )
    }?;
    // SAFETY: success means the buffer starts with a `TOKEN_USER`
    let user = unsafe { &*buffer.as_ptr().cast::<TOKEN_USER>() };
    let mut text = PWSTR::null();
    // SAFETY: the SID lives in `buffer`; `text` receives a `LocalAlloc` string
    unsafe { ConvertSidToStringSidW(user.User.Sid, &raw mut text) }?;
    // SAFETY: `text` is nul-terminated
    let sid = unsafe { text.to_string() };
    // SAFETY: `text` was allocated for us to free, once
    unsafe { LocalFree(Some(HLOCAL(text.0.cast()))) };
    Ok(sid?)
}

/// The SID of the user this process runs as.
pub fn current_user_sid() -> windows::core::Result<String> {
    // SAFETY: the pseudo handle needs no closing
    user_sid(unsafe { GetCurrentProcess() })
}

/// Refuses a pipe another user's process serves under this user's name.
fn verify_server(pipe: &File, user: &str) -> io::Result<()> {
    let mut id = 0;
    let handle = HANDLE(pipe.as_raw_handle());
    // SAFETY: `handle` is the open client end of a pipe
    unsafe { GetNamedPipeServerProcessId(handle, &raw mut id) }?;
    // SAFETY: a plain query by process id
    let process = Owned(unsafe { OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, id) }?);
    let is_other_user = user_sid(process.0)? != user;
    if is_other_user {
        return Err(io::ErrorKind::PermissionDenied.into());
    }
    Ok(())
}

fn open(name: &str) -> io::Result<File> {
    let mut options = OpenOptions::new();
    options
        .read(true)
        .write(true)
        .security_qos_flags(SECURITY_IDENTIFICATION);
    for _ in 0..BUSY_RETRIES {
        match options.open(name) {
            Err(error) if error.raw_os_error() == Some(ERROR_PIPE_BUSY) => {
                thread::sleep(BUSY_PAUSE);
            }
            opened => return opened,
        }
    }
    options.open(name)
}

fn exchange(name: &str, user: &str, request: &str) -> io::Result<String> {
    let mut pipe = open(name)?;
    verify_server(&pipe, user)?;
    pipe.write_all(request.as_bytes())?;
    let mut reply = String::new();
    BufReader::new(pipe.take(MAXIMUM_REPLY_BYTES)).read_line(&mut reply)?;
    // The app writes a whole line; anything less means it went away
    if !reply.ends_with('\n') {
        return Err(io::ErrorKind::UnexpectedEof.into());
    }
    reply.pop();
    Ok(reply)
}

/// Sends `request` (one line, without its newline) and returns the reply line.
/// A blocking pipe read cannot time out, so it runs on a thread that is left
/// behind when the wait ends; the server process is short-lived.
pub(crate) fn ask(name: &str, user: &str, request: &str, wait: Duration) -> io::Result<String> {
    let (sender, receiver) = mpsc::sync_channel(1);
    let (name, user, request) = (name.to_owned(), user.to_owned(), format!("{request}\n"));
    thread::Builder::new().spawn(move || sender.send(exchange(&name, &user, &request)))?;
    receiver
        .recv_timeout(wait)
        .map_err(|_| io::Error::from(io::ErrorKind::TimedOut))?
}
