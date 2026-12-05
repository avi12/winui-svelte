//! The out-of-process COM server of a packaged winui-svelte app: no window, no
//! JavaScript. It answers Explorer and the background task broker, forwards to
//! the app over a named pipe and exits once idle.
#![windows_subsystem = "windows"]

mod command;
mod config;
mod factory;
mod link;
mod live;
mod pipe;
mod task;

use std::thread;
use std::time::Duration;

use windows::Win32::System::Com::{
    CoInitializeEx, CoRegisterClassObject, CoRevokeClassObject, IClassFactory, CLSCTX_LOCAL_SERVER,
    COINIT_MULTITHREADED, REGCLS_MULTIPLEUSE,
};

use crate::config::Config;

const IDLE_TICK: Duration = Duration::from_secs(2);
const IDLE_TICKS_BEFORE_EXIT: u8 = 2;

fn main() -> Result<(), Box<dyn std::error::Error>> {
    let config = Config::load()?;
    let user = pipe::current_user_sid()?;
    // SAFETY: the first COM call on this thread
    unsafe { CoInitializeEx(None, COINIT_MULTITHREADED) }.ok()?;

    let mut registrations = Vec::with_capacity(config.classes.len());
    for class in config.classes {
        let id = class.id;
        let factory: IClassFactory = factory::Factory::new(class, &user, config.app.clone()).into();
        // SAFETY: `factory` stays alive in `registrations` until it is revoked below
        let cookie = unsafe {
            CoRegisterClassObject(
                &raw const id,
                &factory,
                CLSCTX_LOCAL_SERVER,
                REGCLS_MULTIPLEUSE,
            )
        }?;
        registrations.push((cookie, factory));
    }

    let mut idle_ticks = 0;
    while idle_ticks < IDLE_TICKS_BEFORE_EXIT {
        thread::sleep(IDLE_TICK);
        idle_ticks = if live::is_idle() { idle_ticks + 1 } else { 0 };
    }

    for (cookie, _factory) in registrations {
        // SAFETY: `cookie` came from the registration above
        unsafe { CoRevokeClassObject(cookie) }?;
    }
    Ok(())
}
