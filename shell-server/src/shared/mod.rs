//! Used by both the server and the DLL.

/// Image files as GDI bitmaps.
pub mod bitmap;
/// `shell-server.conf`.
pub mod config;
/// Class factories.
pub mod factory;
/// A class's way to the app.
pub mod link;
/// What keeps the server running.
pub mod live;
/// The named pipe exchange.
pub mod pipe;
/// Temporary copies of the streams the shell hands over.
pub mod scratch;
