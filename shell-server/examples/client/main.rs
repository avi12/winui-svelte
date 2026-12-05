//! The test's stand-in for Windows: activates a class through COM.
//! `client <class id> title|state`, `client <class id> invoke <path>`,
//! `client <registration id> task`, which runs a task as a debugger does,
//! `client <class id> thumbnail <path> <size>`, which asks the DLL directly,
//! `client <class id> widget`, which pins and unpins a widget,
//! `client <class id> shell-thumbnail <path>`, which asks the shell, or
//! `client <class id> preview <path>`, which hosts a preview in a hidden window.

#[path = "../../src/server/widget/abi.rs"]
mod abi;
mod command;
#[path = "../../src/server/widget/name.rs"]
mod name;
mod preview;
mod thumbnail;
mod widget;

use windows::core::GUID;
use windows::Win32::System::Com::{
    CoCreateInstance, CoInitializeEx, CLSCTX_ALL, COINIT_APARTMENTTHREADED, COINIT_MULTITHREADED,
};
use windows::Win32::UI::Shell::{IPackageDebugSettings, PackageDebugSettings};

type Outcome<T> = Result<T, Box<dyn std::error::Error>>;

fn task(id: GUID) -> Outcome<()> {
    let class = PackageDebugSettings;
    // SAFETY: COM is initialised and no aggregation is asked for
    let settings: IPackageDebugSettings =
        unsafe { CoCreateInstance(&raw const class, None, CLSCTX_ALL) }?;
    // SAFETY: the id is live for the call
    unsafe { settings.ActivateBackgroundTask(&raw const id) }?;
    Ok(())
}

fn main() -> Outcome<()> {
    let mut arguments = std::env::args().skip(1);
    let id = arguments.next().ok_or("no class id")?;
    let id = GUID::try_from(id.as_str())?;
    let verb = arguments.next().ok_or("no verb")?;
    // The shell and a preview host work from a single-threaded apartment
    let apartment = match verb.as_str() {
        "shell-thumbnail" | "preview" => COINIT_APARTMENTTHREADED,
        _ => COINIT_MULTITHREADED,
    };
    // SAFETY: the first COM call on this thread
    unsafe { CoInitializeEx(None, apartment) }.ok()?;
    let mut next = || arguments.next().ok_or("missing argument");
    match verb.as_str() {
        "task" => task(id),
        "title" => command::title(id),
        "state" => command::state(id),
        "invoke" => command::invoke(id, &next()?),
        "thumbnail" => thumbnail::provider(id, &next()?, next()?.parse()?),
        "shell-thumbnail" => thumbnail::shell(&next()?),
        "widget" => widget::pin_and_unpin(id),
        "preview" => preview::host(id, &next()?),
        _ => Err("unknown verb".into()),
    }
}
