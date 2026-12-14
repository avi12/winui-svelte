//! The board's calls return at once; one worker delivers them in order.
#![expect(
    clippy::ref_as_ptr,
    clippy::inline_always,
    reason = "emitted by the implement macro"
)]
use std::mem::ManuallyDrop;
use std::sync::mpsc::{self, Sender};
use std::thread;
use std::time::Duration;

use windows::core::{implement, IUnknown, Ref, GUID, HRESULT, HSTRING};
use windows::Win32::Foundation::{E_FAIL, E_NOTIMPL, E_POINTER, S_OK};
use windows::Win32::System::Com::IClassFactory;
use winui_svelte_thumbnail::link::Link;
use winui_svelte_thumbnail::live::Hold;

use crate::widget::abi::{
    IWidgetActionInvokedArgs, IWidgetAnalyticsInfoReportedArgs, IWidgetContext,
    IWidgetContextChangedArgs, IWidgetCustomizationRequestedArgs, IWidgetErrorInfoReportedArgs,
    IWidgetMessageReceivedArgs, IWidgetProvider, IWidgetProvider2, IWidgetProvider2_Impl,
    IWidgetProviderAnalytics, IWidgetProviderAnalytics_Impl, IWidgetProviderErrors,
    IWidgetProviderErrors_Impl, IWidgetProviderMessage, IWidgetProviderMessage_Impl,
    IWidgetProvider_Impl,
};
use crate::widget::name::named;
use crate::widget::request::{line, size_name};

const DELIVERY_WAIT: Duration = Duration::from_secs(10);

struct Message {
    request: String,
    /// Whether a closed app is started to receive it.
    should_start: bool,
    /// Keeps the server running until the app has answered.
    _hold: Hold,
}

named!(
    ProviderName,
    ProviderName_Vtbl,
    0x7b0f_6a52_3c1d_4f0e_9a6b_2f54_d1c0_e8a3,
    "Microsoft.Windows.Widgets.Providers.IWidgetProvider"
);

#[implement(
    ProviderName,
    IWidgetProvider,
    IWidgetProvider2,
    IWidgetProviderAnalytics,
    IWidgetProviderErrors,
    IWidgetProviderMessage
)]
struct Provider {
    queue: Sender<Message>,
    _hold: Hold,
}

pub(crate) fn factory(link: Link) -> std::io::Result<IClassFactory> {
    let (queue, messages) = mpsc::channel::<Message>();
    thread::Builder::new().spawn(move || {
        for message in messages {
            // Nobody is left to tell: the board's call has already returned
            drop(if message.should_start {
                link.deliver(&message.request, DELIVERY_WAIT)
            } else {
                link.tell(&message.request, DELIVERY_WAIT)
            });
        }
    })?;
    let make = move || -> IUnknown {
        let provider = Provider {
            queue: queue.clone(),
            _hold: Hold::new(),
        };
        IWidgetProvider::from(provider).into()
    };
    Ok(winui_svelte_thumbnail::factory::factory(make))
}

/// Reads one string property through its vtable slot.
fn text(read: impl FnOnce(*mut HSTRING) -> HRESULT) -> windows::core::Result<String> {
    let mut value = HSTRING::new();
    read(&raw mut value).ok()?;
    Ok(value.to_string_lossy())
}

/// The context's widget id and definition id.
fn ids(context: &IWidgetContext) -> windows::core::Result<(String, String)> {
    // SAFETY: `context` is live and the out pointer is a valid empty string
    let id = text(|value| unsafe { context.widget_id(value) })?;
    // SAFETY: as above
    let definition = text(|value| unsafe { context.definition_id(value) })?;
    Ok((id, definition))
}

/// `verb`, the context's ids and size, then `rest`.
fn context_line(
    verb: &str,
    context: &IWidgetContext,
    rest: Option<&str>,
) -> windows::core::Result<String> {
    let (id, definition) = ids(context)?;
    let mut size = 0;
    // SAFETY: `context` is live and `size` is writable
    unsafe { context.size(&raw mut size) }.ok()?;
    let size = size_name(size).ok_or(E_FAIL)?;
    let mut fields = vec![id.as_str(), &definition, size];
    fields.extend(rest);
    Ok(line(verb, &fields))
}

/// The request of arguments that hold a context and one string.
fn detail_request(
    verb: &str,
    context: impl FnOnce(*mut Option<IWidgetContext>) -> HRESULT,
    detail: impl FnOnce(*mut HSTRING) -> HRESULT,
) -> windows::core::Result<String> {
    let mut value = None;
    context(&raw mut value).ok()?;
    context_line(verb, &value.ok_or(E_POINTER)?, Some(&text(detail)?))
}

fn action_request(arguments: &IWidgetActionInvokedArgs) -> windows::core::Result<String> {
    let mut context = None;
    // SAFETY: `arguments` is live and `context` receives an owned reference
    unsafe { arguments.widget_context(&raw mut context) }.ok()?;
    let (id, definition) = ids(&context.ok_or(E_POINTER)?)?;
    // SAFETY: `arguments` is live and the out pointer is a valid empty string
    let verb = text(|value| unsafe { arguments.verb(value) })?;
    // SAFETY: as above
    let data = text(|value| unsafe { arguments.data(value) })?;
    // SAFETY: as above
    let state = text(|value| unsafe { arguments.custom_state(value) })?;
    Ok(line("action", &[&id, &definition, &verb, &data, &state]))
}

impl Provider_Impl {
    fn send(&self, request: windows::core::Result<String>, should_start: bool) -> HRESULT {
        let request = match request {
            Ok(request) => request,
            Err(error) => return error.code(),
        };
        let message = Message {
            request,
            should_start,
            _hold: Hold::new(),
        };
        match self.queue.send(message) {
            Ok(()) => S_OK,
            Err(_) => E_FAIL,
        }
    }

    fn send_context(&self, verb: &str, context: Option<&IWidgetContext>) -> HRESULT {
        let request = context
            .ok_or_else(|| E_POINTER.into())
            .and_then(|context| context_line(verb, context, None));
        self.send(request, true)
    }
}

impl IWidgetProvider_Impl for Provider_Impl {
    unsafe fn get_iids(&self, _count: *mut u32, _ids: *mut *mut GUID) -> HRESULT {
        E_NOTIMPL
    }

    unsafe fn get_runtime_class_name(&self, _name: *mut HSTRING) -> HRESULT {
        E_NOTIMPL
    }

    unsafe fn get_trust_level(&self, _level: *mut i32) -> HRESULT {
        E_NOTIMPL
    }

    unsafe fn create_widget(&self, context: Ref<'_, IWidgetContext>) -> HRESULT {
        self.send_context("create", context.as_ref())
    }

    unsafe fn delete_widget(
        &self,
        id: ManuallyDrop<HSTRING>,
        custom_state: ManuallyDrop<HSTRING>,
    ) -> HRESULT {
        let (id, state) = (id.to_string_lossy(), custom_state.to_string_lossy());
        self.send(Ok(line("delete", &[&id, &state])), true)
    }

    unsafe fn on_action_invoked(&self, arguments: Ref<'_, IWidgetActionInvokedArgs>) -> HRESULT {
        let request = arguments
            .as_ref()
            .ok_or_else(|| E_POINTER.into())
            .and_then(action_request);
        self.send(request, true)
    }

    unsafe fn on_widget_context_changed(
        &self,
        arguments: Ref<'_, IWidgetContextChangedArgs>,
    ) -> HRESULT {
        let mut context = None;
        if let Some(arguments) = arguments.as_ref() {
            // SAFETY: `arguments` is live and `context` receives an owned reference
            let result = unsafe { arguments.widget_context(&raw mut context) };
            if result.is_err() {
                return result;
            }
        }
        self.send_context("context", context.as_ref())
    }

    unsafe fn activate(&self, context: Ref<'_, IWidgetContext>) -> HRESULT {
        self.send_context("activate", context.as_ref())
    }

    unsafe fn deactivate(&self, id: ManuallyDrop<HSTRING>) -> HRESULT {
        let request = line("deactivate", &[&id.to_string_lossy()]);
        self.send(Ok(request), false)
    }
}

impl IWidgetProvider2_Impl for Provider_Impl {
    unsafe fn get_iids(&self, _count: *mut u32, _ids: *mut *mut GUID) -> HRESULT {
        E_NOTIMPL
    }

    unsafe fn get_runtime_class_name(&self, _name: *mut HSTRING) -> HRESULT {
        E_NOTIMPL
    }

    unsafe fn get_trust_level(&self, _level: *mut i32) -> HRESULT {
        E_NOTIMPL
    }

    unsafe fn on_customization_requested(
        &self,
        arguments: Ref<'_, IWidgetCustomizationRequestedArgs>,
    ) -> HRESULT {
        let request = arguments
            .as_ref()
            .ok_or_else(|| E_POINTER.into())
            .and_then(|arguments| {
                detail_request(
                    "customize",
                    // SAFETY: `arguments` is live and the out pointer is writable
                    |value| unsafe { arguments.widget_context(value) },
                    // SAFETY: as above
                    |value| unsafe { arguments.custom_state(value) },
                )
            });
        self.send(request, true)
    }
}

impl IWidgetProviderAnalytics_Impl for Provider_Impl {
    unsafe fn get_iids(&self, _count: *mut u32, _ids: *mut *mut GUID) -> HRESULT {
        E_NOTIMPL
    }

    unsafe fn get_runtime_class_name(&self, _name: *mut HSTRING) -> HRESULT {
        E_NOTIMPL
    }

    unsafe fn get_trust_level(&self, _level: *mut i32) -> HRESULT {
        E_NOTIMPL
    }

    unsafe fn on_analytics_info_reported(
        &self,
        arguments: Ref<'_, IWidgetAnalyticsInfoReportedArgs>,
    ) -> HRESULT {
        let request = arguments
            .as_ref()
            .ok_or_else(|| E_POINTER.into())
            .and_then(|arguments| {
                detail_request(
                    "analytics",
                    // SAFETY: `arguments` is live and the out pointer is writable
                    |value| unsafe { arguments.widget_context(value) },
                    // SAFETY: as above
                    |value| unsafe { arguments.analytics_json(value) },
                )
            });
        self.send(request, false)
    }
}

impl IWidgetProviderErrors_Impl for Provider_Impl {
    unsafe fn get_iids(&self, _count: *mut u32, _ids: *mut *mut GUID) -> HRESULT {
        E_NOTIMPL
    }

    unsafe fn get_runtime_class_name(&self, _name: *mut HSTRING) -> HRESULT {
        E_NOTIMPL
    }

    unsafe fn get_trust_level(&self, _level: *mut i32) -> HRESULT {
        E_NOTIMPL
    }

    unsafe fn on_error_info_reported(
        &self,
        arguments: Ref<'_, IWidgetErrorInfoReportedArgs>,
    ) -> HRESULT {
        let request = arguments
            .as_ref()
            .ok_or_else(|| E_POINTER.into())
            .and_then(|arguments| {
                detail_request(
                    "error",
                    // SAFETY: `arguments` is live and the out pointer is writable
                    |value| unsafe { arguments.widget_context(value) },
                    // SAFETY: as above
                    |value| unsafe { arguments.error_json(value) },
                )
            });
        self.send(request, false)
    }
}

impl IWidgetProviderMessage_Impl for Provider_Impl {
    unsafe fn get_iids(&self, _count: *mut u32, _ids: *mut *mut GUID) -> HRESULT {
        E_NOTIMPL
    }

    unsafe fn get_runtime_class_name(&self, _name: *mut HSTRING) -> HRESULT {
        E_NOTIMPL
    }

    unsafe fn get_trust_level(&self, _level: *mut i32) -> HRESULT {
        E_NOTIMPL
    }

    unsafe fn on_message_received(
        &self,
        arguments: Ref<'_, IWidgetMessageReceivedArgs>,
    ) -> HRESULT {
        let request = arguments
            .as_ref()
            .ok_or_else(|| E_POINTER.into())
            .and_then(|arguments| {
                detail_request(
                    "message",
                    // SAFETY: `arguments` is live and the out pointer is writable
                    |value| unsafe { arguments.widget_context(value) },
                    // SAFETY: as above
                    |value| unsafe { arguments.message(value) },
                )
            });
        self.send(request, true)
    }
}
