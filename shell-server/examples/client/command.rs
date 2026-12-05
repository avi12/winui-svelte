//! Explorer's command, as the context menu calls it.
use windows::core::{GUID, HSTRING};
use windows::Win32::System::Com::{CoCreateInstance, CoTaskMemFree, CLSCTX_LOCAL_SERVER};
use windows::Win32::UI::Shell::{
    IExplorerCommand, IShellItem, IShellItemArray, SHCreateItemFromParsingName,
    SHCreateShellItemArrayFromShellItem,
};

use crate::Outcome;

fn activate(id: GUID) -> windows::core::Result<IExplorerCommand> {
    // SAFETY: COM is initialised and no aggregation is asked for
    unsafe { CoCreateInstance(&raw const id, None, CLSCTX_LOCAL_SERVER) }
}

pub(super) fn title(id: GUID) -> Outcome<()> {
    let command = activate(id)?;
    // SAFETY: `command` is live and the command accepts no item array
    let raw = unsafe { command.GetTitle(None::<&IShellItemArray>) }?;
    // SAFETY: `raw` is a nul-terminated string
    let text = unsafe { raw.to_string() };
    // SAFETY: the callee allocated `raw` for the caller to free, once
    unsafe { CoTaskMemFree(Some(raw.0.cast())) };
    println!("{}", text?);
    Ok(())
}

pub(super) fn state(id: GUID) -> Outcome<()> {
    let command = activate(id)?;
    // SAFETY: `command` is live and the command accepts no item array
    let state = unsafe { command.GetState(None::<&IShellItemArray>, false) }?;
    println!("{state}");
    Ok(())
}

pub(super) fn invoke(id: GUID, path: &str) -> Outcome<()> {
    let command = activate(id)?;
    // SAFETY: the string is live and nul-terminated
    let item: IShellItem = unsafe { SHCreateItemFromParsingName(&HSTRING::from(path), None) }?;
    // SAFETY: `item` is a live interface pointer
    let items: IShellItemArray = unsafe { SHCreateShellItemArrayFromShellItem(&item) }?;
    // SAFETY: both interfaces are live
    unsafe { command.Invoke(&items, None) }?;
    Ok(())
}
