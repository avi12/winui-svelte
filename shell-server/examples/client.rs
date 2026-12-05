//! The test's stand-in for Explorer: activates the command through COM.
//! `client <class id> title|state`, `client <class id> invoke <path>`, or
//! `client <registration id> task`, which runs a task as a debugger does, or
//! `client <class id> thumbnail <path> <size>`, which prints the bitmap's size.
use windows::core::{Interface, GUID, HSTRING};
use windows::Win32::Graphics::Gdi::{DeleteObject, GetObjectW, BITMAP, HBITMAP};
use windows::Win32::System::Com::{
    CoCreateInstance, CoInitializeEx, CoTaskMemFree, CLSCTX_ALL, CLSCTX_LOCAL_SERVER,
    COINIT_MULTITHREADED, STGM_READ,
};
use windows::Win32::UI::Shell::PropertiesSystem::IInitializeWithStream;
use windows::Win32::UI::Shell::{
    IExplorerCommand, IPackageDebugSettings, IShellItem, IShellItemArray, IThumbnailProvider,
    PackageDebugSettings, SHCreateItemFromParsingName, SHCreateShellItemArrayFromShellItem,
    SHCreateStreamOnFileEx, WTS_ALPHATYPE,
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

/// Activates the DLL in its surrogate, as the thumbnail cache does.
fn thumbnail(id: GUID, path: &str, size: u32) -> Outcome<()> {
    // SAFETY: COM is initialised and no aggregation is asked for
    let provider: IThumbnailProvider =
        unsafe { CoCreateInstance(&raw const id, None, CLSCTX_LOCAL_SERVER) }?;
    let path = HSTRING::from(path);
    // SAFETY: the string is live and nul-terminated
    let stream = unsafe { SHCreateStreamOnFileEx(&path, STGM_READ.0, 0, false, None) }?;
    let initializer: IInitializeWithStream = provider.cast()?;
    // SAFETY: both interfaces are live
    unsafe { initializer.Initialize(&stream, STGM_READ.0) }?;
    let mut bitmap = HBITMAP::default();
    let mut alpha = WTS_ALPHATYPE::default();
    // SAFETY: both out pointers are writable
    unsafe { provider.GetThumbnail(size, &raw mut bitmap, &raw mut alpha) }?;
    let mut details = BITMAP::default();
    let length = i32::try_from(size_of::<BITMAP>())?;
    // SAFETY: `details` is writable for `length` bytes
    let written = unsafe { GetObjectW(bitmap.into(), length, Some((&raw mut details).cast())) };
    // SAFETY: the caller owns the thumbnail and deletes it once
    let is_deleted = unsafe { DeleteObject(bitmap.into()) };
    if written == 0 || !is_deleted.as_bool() {
        return Err("not a bitmap".into());
    }

    println!("{}x{}", details.bmWidth, details.bmHeight);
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

    if verb.as_deref() == Some("thumbnail") {
        let path = arguments.next().ok_or("no path")?;
        let size = arguments.next().ok_or("no size")?.parse()?;
        return thumbnail(id, &path, size);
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
