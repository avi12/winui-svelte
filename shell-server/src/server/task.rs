//! A background task: the broker's `Run` becomes a `task` request to the app,
//! and the deferral completes when the app's handler has answered.
#![expect(
    clippy::ref_as_ptr,
    clippy::inline_always,
    reason = "emitted by the implement macro"
)]
use std::thread;
use std::time::Duration;

use windows::core::{implement, Error, IUnknown, Ref};
use windows::ApplicationModel::Background::{
    IBackgroundTask, IBackgroundTaskInstance, IBackgroundTask_Impl,
};
use windows::Win32::Foundation::{E_OUTOFMEMORY, E_POINTER};
use windows::Win32::System::Com::IClassFactory;

use crate::details;
use winui_svelte_thumbnail::link::Link;
use winui_svelte_thumbnail::live::Hold;

/// A little under the ten minutes Windows gives a task.
const TASK_WAIT: Duration = Duration::from_mins(9);

#[implement(IBackgroundTask)]
struct BackgroundTask {
    link: Link,
    _hold: Hold,
}

pub(crate) fn factory(link: Link) -> IClassFactory {
    winui_svelte_thumbnail::factory::factory(move || -> IUnknown {
        IBackgroundTask::from(BackgroundTask::new(link.clone())).into()
    })
}

impl BackgroundTask {
    fn new(link: Link) -> Self {
        Self {
            link,
            _hold: Hold::new(),
        }
    }
}

impl IBackgroundTask_Impl for BackgroundTask_Impl {
    fn Run(&self, instance: Ref<IBackgroundTaskInstance>) -> windows::core::Result<()> {
        let instance = instance.as_ref().ok_or_else(|| Error::from(E_POINTER))?;
        let name = instance.Task()?.Name()?.to_string_lossy();
        // Time and system triggers have no details, which reads as an error
        let details = instance.TriggerDetails().ok();
        let request = match details.map(|details| details::json(&details)) {
            Some(Ok(Some(json))) => format!("task\t{name}\t{json}"),
            _ => format!("task\t{name}"),
        };
        let deferral = instance.GetDeferral()?;
        let link = self.link.clone();
        let hold = Hold::new();
        thread::Builder::new()
            .spawn(move || {
                // A failed delivery still completes: Windows would only wait for the deadline
                drop(link.deliver(&request, TASK_WAIT));
                if let Err(error) = deferral.Complete() {
                    debug_assert!(false, "Complete: {error}");
                }
                drop(hold);
            })
            .map_err(|_| Error::from(E_OUTOFMEMORY))?;
        Ok(())
    }
}
