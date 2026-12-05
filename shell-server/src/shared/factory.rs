//! The class factory of one configured class.
#![expect(
    clippy::ref_as_ptr,
    clippy::inline_always,
    reason = "emitted by the implement macro"
)]
use std::ffi::c_void;

use windows::core::{implement, IUnknown, Interface, Ref, BOOL, GUID};
use windows::Win32::Foundation::CLASS_E_NOAGGREGATION;
use windows::Win32::System::Com::{IClassFactory, IClassFactory_Impl};

type Make = Box<dyn Fn() -> IUnknown + Send + Sync>;

#[implement(IClassFactory)]
struct Factory {
    make: Make,
}

/// A factory that answers each activation with a new object from `make`.
pub fn factory(make: impl Fn() -> IUnknown + Send + Sync + 'static) -> IClassFactory {
    Factory {
        make: Box::new(make),
    }
    .into()
}

impl IClassFactory_Impl for Factory_Impl {
    fn CreateInstance(
        &self,
        outer: Ref<IUnknown>,
        iid: *const GUID,
        object: *mut *mut c_void,
    ) -> windows::core::Result<()> {
        if outer.is_some() {
            return Err(CLASS_E_NOAGGREGATION.into());
        }

        let instance = (self.make)();
        // SAFETY: COM passes a valid `iid` and out pointer to `CreateInstance`
        unsafe { instance.query(iid, object) }.ok()
    }

    fn LockServer(&self, _lock: BOOL) -> windows::core::Result<()> {
        Ok(())
    }
}
