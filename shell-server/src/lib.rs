//! What the shell server and the thumbnail DLL share, and the DLL itself.
//! Everything forwards to the JavaScript app over a named pipe.
mod shared;
mod thumbnail;

pub use shared::{bitmap, config, factory, link, live, pipe, scratch};
