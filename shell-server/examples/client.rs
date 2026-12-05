//! The test's stand-in for Explorer: activates the command through COM.
//! `client <class id> title|state`, `client <class id> invoke <path>`, or
//! `client <registration id> task`, which runs a task as a debugger does.
use windows::core::{GUID, HSTRING};
use windows::Win32::System::Com::{
    CoCreateInstance, CoInitializeEx, CoTaskMemFree, CLSCTX_ALL, CLSCTX_LOCAL_SERVER,
    COINIT_MULTITHREADED,
};
use windows::Win32::UI::Shell::{
    IExplorerCommand, IPackageDebugSettings, IShellItem, IShellItemArray, PackageDebugSettings,
    SHCreateItemFromParsingName, SHCreateShellItemArrayFromShellItem,
};

type Outcome<T> = Result<T, Box<dyn std::error::Error>>;

fn title(command: &IExplorerCommand) -> Outcome<String> {
    // SAFETY: `command` is live and the command accepts no item array
    let raw = unsafe { command.GetTitle(None::<&IShellItemArray>) }?;
    // SAFETY: `raw` is a nul-terminated string
    let text = unsafe { raw.to_string() };
    // SAFETY: the callee allocated `raw` for the caller to free, once
    unsafe { CoTaskMemFree(Some(raw.0.cast())) };
    Ok(text?)
}

fn invoke(command: &IExplorerCommand, path: &str) -> Outcome<()> {
    // SAFETY: the string is live and nul-terminated
    let item: IShellItem = unsafe { SHCreateItemFromParsingName(&HSTRING::from(path), None) }?;
    // SAFETY: `item` is a live interface pointer
    let items: IShellItemArray = unsafe { SHCreateShellItemArrayFromShellItem(&item) }?;
    // SAFETY: both interfaces are live
    unsafe { command.Invoke(&items, None) }?;
    Ok(())
}

fn main() -> Outcome<()> {
    let mut arguments = std::env::args().skip(1);
    let id = arguments.next().ok_or("no class id")?;
    let id = GUID::try_from(id.as_str())?;
    // SAFETY: the first COM call on this thread
    unsafe { CoInitializeEx(None, COINIT_MULTITHREADED) }.ok()?;
    let verb = arguments.next();
    if verb.as_deref() == Some("task") {
        // SAFETY: COM is initialised and no aggregation is asked for
        let class = PackageDebugSettings;
        // SAFETY: COM is initialised and no aggregation is asked for
        let settings: IPackageDebugSettings =
            unsafe { CoCreateInstance(&raw const class, None, CLSCTX_ALL) }?;
        // SAFETY: the id is live for the call
        unsafe { settings.ActivateBackgroundTask(&raw const id) }?;
        return Ok(());
    }

    // SAFETY: COM is initialised and no aggregation is asked for
    let command: IExplorerCommand =
        unsafe { CoCreateInstance(&raw const id, None, CLSCTX_LOCAL_SERVER) }?;
    match verb.as_deref() {
        Some("title") => println!("{}", title(&command)?),
        Some("state") => {
            // SAFETY: `command` is live and the command accepts no item array
            let state = unsafe { command.GetState(None::<&IShellItemArray>, false) }?;
            println!("{state}");
        }
        Some("invoke") => invoke(&command, &arguments.next().ok_or("no path")?)?,
        _ => return Err("usage: client <class id> title|state|invoke <path>".into()),
    }
    Ok(())
}
