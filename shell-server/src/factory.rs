//! The class factory of one configured class.
#![expect(
    clippy::ref_as_ptr,
    clippy::inline_always,
    reason = "emitted by the implement macro"
)]
use std::ffi::c_void;

use windows::core::{implement, IUnknown, Interface, Ref, BOOL, GUID};
use windows::ApplicationModel::Background::IBackgroundTask;
use windows::Win32::Foundation::CLASS_E_NOAGGREGATION;
use windows::Win32::System::Com::{IClassFactory, IClassFactory_Impl};
use windows::Win32::UI::Shell::IExplorerCommand;

use crate::command::ExplorerCommand;
use crate::config::{App, Class, Kind};
use crate::link::Link;
use crate::task::BackgroundTask;

#[implement(IClassFactory)]
pub(crate) struct Factory {
    class: Class,
    link: Link,
}

impl Factory {
    pub(crate) fn new(class: Class, user: &str, app: App) -> Self {
        let link = Link::new(class.id, user, app);
        Self { class, link }
    }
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

        let link = self.link.clone();
        let instance: IUnknown = match &self.class.kind {
            Kind::Command { title } => {
                IExplorerCommand::from(ExplorerCommand::new(self.class.id, title.clone(), link))
                    .into()
            }
            Kind::Task => IBackgroundTask::from(BackgroundTask::new(link)).into(),
        };
        // SAFETY: COM passes a valid `iid` and out pointer to `CreateInstance`
        unsafe { instance.query(iid, object) }.ok()
    }

    fn LockServer(&self, _lock: BOOL) -> windows::core::Result<()> {
        Ok(())
    }
}
