//! The thumbnail DLL's exports: a surrogate process asks for a class factory.
mod provider;

use std::ffi::{c_void, OsString};
use std::os::windows::ffi::OsStringExt;
use std::path::PathBuf;

use windows::core::{Interface, GUID, HRESULT, PCWSTR};
use windows::Win32::Foundation::{CLASS_E_CLASSNOTAVAILABLE, E_FAIL, E_POINTER, HMODULE, S_FALSE};
use windows::Win32::System::Com::IClassFactory;
use windows::Win32::System::LibraryLoader::{
    GetModuleFileNameW, GetModuleHandleExW, GET_MODULE_HANDLE_EX_FLAG_FROM_ADDRESS,
    GET_MODULE_HANDLE_EX_FLAG_UNCHANGED_REFCOUNT,
};

use crate::shared::config::{Config, Kind};
use crate::shared::factory::factory;
use crate::shared::link::Link;
use crate::shared::pipe;

/// The longest path Windows accepts.
const MAXIMUM_PATH: usize = 32_768;

/// Any address inside this DLL names it.
static ANCHOR: u16 = 0;

fn module_path() -> windows::core::Result<PathBuf> {
    let mut module = HMODULE::default();
    // SAFETY: with `FROM_ADDRESS` the name is an address inside the module, not a string
    unsafe {
        GetModuleHandleExW(
            GET_MODULE_HANDLE_EX_FLAG_FROM_ADDRESS | GET_MODULE_HANDLE_EX_FLAG_UNCHANGED_REFCOUNT,
            PCWSTR(&raw const ANCHOR),
            &raw mut module,
        )
    }?;
    let mut buffer = vec![0_u16; MAXIMUM_PATH];
    // SAFETY: `module` is this loaded DLL and `buffer` is writable
    let length = unsafe { GetModuleFileNameW(Some(module), &mut buffer) };
    let name = buffer.get(..usize::try_from(length)?);
    let name = name.filter(|name| !name.is_empty()).ok_or(E_FAIL)?;
    Ok(OsString::from_wide(name).into())
}

fn class_factory(id: GUID) -> windows::core::Result<IClassFactory> {
    let config = Config::load_beside(&module_path()?).map_err(|_| E_FAIL)?;
    let is_ours = config
        .classes
        .iter()
        .any(|class| class.id == id && matches!(class.kind, Kind::Thumbnail));
    if !is_ours {
        return Err(CLASS_E_CLASSNOTAVAILABLE.into());
    }

    let link = Link::new(id, &pipe::current_user_sid()?, config.app);
    Ok(factory(move || provider::create(link.clone())))
}

/// COM's way into the DLL.
///
/// # Safety
///
/// `class_id` and `iid` are readable and `object` is writable, or null.
#[export_name = "winui_svelte_get_class_object"]
unsafe extern "system" fn dll_get_class_object(
    class_id: *const GUID,
    iid: *const GUID,
    object: *mut *mut c_void,
) -> HRESULT {
    // SAFETY: the caller passes a readable class id or null
    let Some(&id) = (unsafe { class_id.as_ref() }) else {
        return E_POINTER;
    };
    let is_null = iid.is_null() || object.is_null();
    if is_null {
        return E_POINTER;
    }

    match class_factory(id) {
        // SAFETY: both pointers were checked and COM owns their validity
        Ok(factory) => unsafe { factory.query(iid, object) },
        Err(error) => error.code(),
    }
}

/// Never unloaded: a pipe wait that timed out may still be running in this code,
/// and the surrogate exits by itself.
#[export_name = "winui_svelte_can_unload_now"]
extern "system" fn dll_can_unload_now() -> HRESULT {
    S_FALSE
}
