//! The out-of-process COM server of a packaged winui-svelte app: no window of its
//! own, no JavaScript. It answers Explorer, the background task broker, the
//! widget board and preview hosts, forwards to the app over a named pipe and
//! exits once idle.
#![windows_subsystem = "windows"]

mod classes;
mod command;
mod details;
mod preview;
mod task;
mod widget;

use std::thread;
use std::time::Duration;

use windows::Win32::System::Com::{CoInitializeEx, COINIT_MULTITHREADED};
use winui_svelte_thumbnail::config::{Config, Kind};
use winui_svelte_thumbnail::link::Link;
use winui_svelte_thumbnail::{live, pipe};

use crate::classes::Registrations;

const IDLE_TICK: Duration = Duration::from_secs(2);
const IDLE_TICKS_BEFORE_EXIT: u8 = 2;

fn main() -> Result<(), Box<dyn std::error::Error>> {
    let config = Config::load_beside(&std::env::current_exe()?)?;
    let user = pipe::current_user_sid()?;
    // SAFETY: the first COM call on this thread
    unsafe { CoInitializeEx(None, COINIT_MULTITHREADED) }.ok()?;

    let mut registrations = Registrations::default();
    let mut previews = Vec::new();
    for class in config.classes {
        let id = class.id;
        let link = Link::new(id, &user, config.app.clone());
        match class.kind {
            Kind::Command { title } => registrations.add(id, command::factory(id, title, link))?,
            Kind::Task => registrations.add(id, task::factory(link))?,
            Kind::Widget => registrations.add(id, widget::factory(link)?)?,
            Kind::Preview => previews.push((id, link)),
            // The DLL's, in a surrogate process
            Kind::Thumbnail => {}
        }
    }
    let previews = preview::Apartment::start(previews)?;

    let mut idle_ticks = 0;
    loop {
        let is_waiting = idle_ticks < IDLE_TICKS_BEFORE_EXIT;
        if !is_waiting {
            break;
        }
        thread::sleep(IDLE_TICK);
        idle_ticks = if live::is_idle() { idle_ticks + 1 } else { 0 };
    }

    if let Some(previews) = previews {
        previews.stop()?;
    }
    registrations.revoke()?;
    Ok(())
}
