//! The class objects one apartment has registered.
use windows::core::GUID;
use windows::Win32::System::Com::{
    CoRegisterClassObject, CoRevokeClassObject, IClassFactory, CLSCTX_LOCAL_SERVER,
    REGCLS_MULTIPLEUSE,
};

#[derive(Default)]
pub(crate) struct Registrations(Vec<(u32, IClassFactory)>);

impl Registrations {
    pub(crate) fn add(&mut self, id: GUID, factory: IClassFactory) -> windows::core::Result<()> {
        // SAFETY: `factory` stays alive in this list until it is revoked
        let cookie = unsafe {
            CoRegisterClassObject(
                &raw const id,
                &factory,
                CLSCTX_LOCAL_SERVER,
                REGCLS_MULTIPLEUSE,
            )
        }?;
        self.0.push((cookie, factory));
        Ok(())
    }

    pub(crate) fn revoke(self) -> windows::core::Result<()> {
        for (cookie, _factory) in self.0 {
            // SAFETY: `cookie` came from the registration above
            unsafe { CoRevokeClassObject(cookie) }?;
        }
        Ok(())
    }
}
