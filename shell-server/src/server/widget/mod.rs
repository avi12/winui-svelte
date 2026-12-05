//! The widget provider: the board's calls become requests to the app.
mod abi;
mod name;
mod provider;
mod request;

pub(crate) use provider::factory;
