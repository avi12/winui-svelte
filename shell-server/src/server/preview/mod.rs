//! The preview handler, on a single-threaded apartment with a message pump.
mod apartment;
mod handler;
mod view;

pub(crate) use apartment::Apartment;
