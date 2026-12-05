//! The widget provider: the board's calls become requests to the app.
mod abi;
mod provider;
mod request;

pub(crate) use provider::factory;
