//! The widgets board: it hands the provider a context and later unpins it.
//! The provider's proxy is made from `Microsoft.Windows.Widgets.winmd`, which
//! must lie beside this executable, since it has no package.
#![expect(
    clippy::ref_as_ptr,
    clippy::inline_always,
    reason = "emitted by the implement macro"
)]
use std::mem::ManuallyDrop;

use windows::core::{implement, Ref, GUID, HRESULT, HSTRING};
use windows::Win32::Foundation::{E_NOTIMPL, E_POINTER, S_OK};
use windows::Win32::System::Com::{CoCreateInstance, CLSCTX_LOCAL_SERVER};

use crate::abi::{IWidgetContext, IWidgetContext_Impl, IWidgetProvider};
use crate::name::named;
use crate::Outcome;

const WIDGET_ID: &str = "test-widget";
const DEFINITION_ID: &str = "test-definition";
const MEDIUM: i32 = 1;

named!(
    ContextName,
    ContextName_Vtbl,
    0x1d8c_4e07_92ab_4a55_b0f3_6c7e_5a91_d24b,
    "Microsoft.Windows.Widgets.Providers.IWidgetContext"
);

#[implement(ContextName, IWidgetContext)]
struct Context;

/// Writes an owned string to an out pointer.
///
/// # Safety
///
/// `value` is null or writable, holding no string to drop.
unsafe fn give(value: *mut HSTRING, text: &str) -> HRESULT {
    if value.is_null() {
        return E_POINTER;
    }

    // SAFETY: the caller's contract
    unsafe { value.write(text.into()) };
    S_OK
}

impl IWidgetContext_Impl for Context_Impl {
    unsafe fn get_iids(&self, _count: *mut u32, _ids: *mut *mut GUID) -> HRESULT {
        E_NOTIMPL
    }

    unsafe fn get_runtime_class_name(&self, _name: *mut HSTRING) -> HRESULT {
        E_NOTIMPL
    }

    unsafe fn get_trust_level(&self, _level: *mut i32) -> HRESULT {
        E_NOTIMPL
    }

    unsafe fn widget_id(&self, value: *mut HSTRING) -> HRESULT {
        // SAFETY: COM passes an empty out string
        unsafe { give(value, WIDGET_ID) }
    }

    unsafe fn definition_id(&self, value: *mut HSTRING) -> HRESULT {
        // SAFETY: as above
        unsafe { give(value, DEFINITION_ID) }
    }

    unsafe fn size(&self, value: *mut i32) -> HRESULT {
        if value.is_null() {
            return E_POINTER;
        }

        // SAFETY: checked above; COM owns its validity
        unsafe { value.write(MEDIUM) };
        S_OK
    }
}

pub(super) fn pin_and_unpin(id: GUID) -> Outcome<()> {
    // SAFETY: COM is initialised and no aggregation is asked for
    let provider: IWidgetProvider =
        unsafe { CoCreateInstance(&raw const id, None, CLSCTX_LOCAL_SERVER) }?;
    let context: IWidgetContext = Context.into();
    // SAFETY: both interfaces are live
    unsafe { provider.create_widget(Ref::from(&context)) }.ok()?;
    let widget = ManuallyDrop::new(HSTRING::from(WIDGET_ID));
    let state = ManuallyDrop::new(HSTRING::from("kept state"));
    // SAFETY: the callee only borrows the strings; this short-lived process leaks them
    let deleted = unsafe { provider.delete_widget(widget, state) };
    deleted.ok()?;
    Ok(())
}
