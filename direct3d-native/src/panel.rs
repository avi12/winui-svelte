//! The link between a swap chain and a `Microsoft.UI.Xaml.Controls.SwapChainPanel`.

use std::ffi::c_void;
use std::ptr;

use napi::bindgen_prelude::BigInt;
use windows::core::{IUnknown, Interface};
use windows::Win32::Graphics::Dxgi::IDXGISwapChain1;

use crate::gpu::{failed, invalid};
use dxinterop::ISwapChainPanelNative;

// microsoft.ui.xaml.media.dxinterop.h of the Windows App SDK, which the windows crate lacks.
// A module of its own, because the lint the interface macro trips is on the items it generates.
#[expect(
    clippy::transmute_ptr_to_ptr,
    reason = "the interface macro expands to it"
)]
mod dxinterop {
    use std::ffi::c_void;

    use windows::core::{IUnknown, IUnknown_Vtbl, HRESULT};

    #[windows::core::interface("63aad0b8-7c24-40ff-85a8-640d944cc325")]
    pub(super) unsafe trait ISwapChainPanelNative: IUnknown {
        pub(super) unsafe fn set_swap_chain(&self, chain: *mut c_void) -> HRESULT;
    }
}

/// A panel showing a swap chain, until dropped.
pub(crate) struct PanelLink(ISwapChainPanelNative);

impl PanelLink {
    pub(crate) fn new(address: &BigInt, chain: &IDXGISwapChain1) -> napi::Result<Self> {
        let (is_negative, value, is_lossless) = address.get_u64();
        let address = usize::try_from(value).map_err(failed)?;
        let is_invalid = is_negative || !is_lossless || address == 0;
        if is_invalid {
            return Err(invalid("not a COM pointer"));
        }
        let pointer = ptr::with_exposed_provenance_mut::<c_void>(address);
        // SAFETY: the caller passes the address of a live COM object, which it keeps alive
        let panel = unsafe { IUnknown::from_raw_borrowed(&pointer) }
            .ok_or_else(|| invalid("not a COM pointer"))?
            .cast::<ISwapChainPanelNative>()
            .map_err(|_| invalid("the element is not a SwapChainPanel"))?;
        // SAFETY: the chain is a live swap chain; the panel takes its own reference
        unsafe { panel.set_swap_chain(chain.as_raw()) }
            .ok()
            .map_err(failed)?;
        Ok(Self(panel))
    }
}

impl Drop for PanelLink {
    fn drop(&mut self) {
        // SAFETY: a null chain is how a panel is told to let go of the one it shows
        let result = unsafe { self.0.set_swap_chain(ptr::null_mut()) };
        // A closing window has already let go, and a drop has nobody to tell
        drop(result.ok());
    }
}
