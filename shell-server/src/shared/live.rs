//! What keeps the server running: live objects and work still on its way.
use std::sync::atomic::{AtomicUsize, Ordering};

static LIVE: AtomicUsize = AtomicUsize::new(0);

/// Held for as long as the server must not exit.
pub struct Hold;

impl Hold {
    /// Counts one more thing in flight.
    pub fn new() -> Self {
        LIVE.fetch_add(1, Ordering::SeqCst);
        Self
    }
}

impl Default for Hold {
    fn default() -> Self {
        Self::new()
    }
}

impl Drop for Hold {
    fn drop(&mut self) {
        LIVE.fetch_sub(1, Ordering::SeqCst);
    }
}

/// Whether nothing holds the server.
pub fn is_idle() -> bool {
    LIVE.load(Ordering::SeqCst) == 0
}
