//! The Explorer command: title and state come from the running app, else from
//! the configuration; invoking starts the app when it is closed.
#![expect(
    clippy::ref_as_ptr,
    clippy::inline_always,
    reason = "emitted by the implement macro"
)]
use std::thread;
use std::time::Duration;

use windows::core::{implement, Error, IUnknown, Ref, BOOL, GUID, PWSTR};
use windows::Win32::Foundation::{E_NOTIMPL, E_OUTOFMEMORY};
use windows::Win32::System::Com::{CoTaskMemFree, IBindCtx, IClassFactory};
use windows::Win32::UI::Shell::{
    IEnumExplorerCommand, IExplorerCommand, IExplorerCommand_Impl, IShellItemArray, SHStrDupW,
    ECS_ENABLED, SIGDN_FILESYSPATH,
};

use winui_svelte_thumbnail::link::Link;
use winui_svelte_thumbnail::live::Hold;

const INVOKE_WAIT: Duration = Duration::from_secs(10);

#[implement(IExplorerCommand)]
struct ExplorerCommand {
    id: GUID,
    title: String,
    link: Link,
    _hold: Hold,
}

pub(crate) fn factory(id: GUID, title: String, link: Link) -> IClassFactory {
    winui_svelte_thumbnail::factory::factory(move || -> IUnknown {
        let command = ExplorerCommand::new(id, title.clone(), link.clone());
        IExplorerCommand::from(command).into()
    })
}

impl ExplorerCommand {
    fn new(id: GUID, title: String, link: Link) -> Self {
        Self {
            id,
            title,
            link,
            _hold: Hold::new(),
        }
    }

    /// The app's `(state, title)`, when it answers.
    fn state(&self) -> Option<(u32, String)> {
        let reply = self.link.query("state").ok()?;
        let (state, title) = reply.split_once('\t')?;
        Some((state.parse().ok()?, title.to_owned()))
    }
}

/// A `CoTaskMemAlloc` copy of `text`, owned by the COM caller.
fn com_string(text: &str) -> windows::core::Result<PWSTR> {
    let wide: Vec<u16> = text.encode_utf16().chain([0]).collect();
    // SAFETY: `wide` is nul-terminated and outlives the call
    unsafe { SHStrDupW(PWSTR(wide.as_ptr().cast_mut())) }
}

fn path(items: &IShellItemArray, index: u32) -> windows::core::Result<String> {
    // SAFETY: `index` is below the count the array reported
    let item = unsafe { items.GetItemAt(index) }?;
    // SAFETY: `item` is a live interface pointer
    let name = unsafe { item.GetDisplayName(SIGDN_FILESYSPATH) }?;
    // SAFETY: `name` is a nul-terminated string from the shell
    let path = unsafe { name.to_string() };
    // SAFETY: the shell allocated `name` for us to free, once
    unsafe { CoTaskMemFree(Some(name.0.cast())) };
    Ok(path?)
}

/// The `invoke` request: the verb, then one field per selected path.
fn invoke_request(items: Option<&IShellItemArray>) -> windows::core::Result<String> {
    let mut request = String::from("invoke");
    let Some(items) = items else {
        return Ok(request);
    };

    // SAFETY: `items` is a live interface pointer
    let count = unsafe { items.GetCount() }?;
    for i_item in 0..count {
        // An item with no file system path (a library, a phone) is left out
        if let Ok(path) = path(items, i_item) {
            request.push('\t');
            request.push_str(&path);
        }
    }
    Ok(request)
}

impl IExplorerCommand_Impl for ExplorerCommand_Impl {
    fn GetTitle(&self, _items: Ref<IShellItemArray>) -> windows::core::Result<PWSTR> {
        let answered = self.state().map(|(_, title)| title);
        match answered {
            Some(title) if !title.is_empty() => com_string(&title),
            _ => com_string(&self.title),
        }
    }

    fn GetIcon(&self, _items: Ref<IShellItemArray>) -> windows::core::Result<PWSTR> {
        Err(E_NOTIMPL.into())
    }

    fn GetToolTip(&self, _items: Ref<IShellItemArray>) -> windows::core::Result<PWSTR> {
        Err(E_NOTIMPL.into())
    }

    fn GetCanonicalName(&self) -> windows::core::Result<GUID> {
        Ok(self.id)
    }

    fn GetState(&self, _items: Ref<IShellItemArray>, _slow: BOOL) -> windows::core::Result<u32> {
        let enabled = u32::try_from(ECS_ENABLED.0)?;
        Ok(self.state().map_or(enabled, |(state, _)| state))
    }

    fn Invoke(
        &self,
        items: Ref<IShellItemArray>,
        _context: Ref<IBindCtx>,
    ) -> windows::core::Result<()> {
        // The items are only valid during this call; the delivery is not
        let request = invoke_request(items.as_ref())?;
        let link = self.link.clone();
        let hold = Hold::new();
        thread::Builder::new()
            .spawn(move || {
                // Nobody is left to tell: Explorer's call has already returned
                drop(link.deliver(&request, INVOKE_WAIT));
                drop(hold);
            })
            .map_err(|_| Error::from(E_OUTOFMEMORY))?;
        Ok(())
    }

    fn GetFlags(&self) -> windows::core::Result<u32> {
        Ok(0)
    }

    fn EnumSubCommands(&self) -> windows::core::Result<IEnumExplorerCommand> {
        Err(E_NOTIMPL.into())
    }
}
