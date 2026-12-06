//! The widgets board: it hands the provider a context, asks it to customise,
//! sends it a web message, reports to it and later unpins it.
//! The provider's proxies are made from `Microsoft.Windows.Widgets.winmd`, which
//! only a packaged board finds for every interface: the test gives it a package.
#![expect(
    clippy::ref_as_ptr,
    clippy::inline_always,
    reason = "emitted by the implement macro"
)]
use std::mem::ManuallyDrop;

use windows::core::{implement, Interface, Ref, GUID, HRESULT, HSTRING};
use windows::Win32::Foundation::{E_NOTIMPL, E_POINTER, S_OK};
use windows::Win32::System::Com::{CoCreateInstance, CLSCTX_LOCAL_SERVER};

use crate::abi::{
    IWidgetAnalyticsInfoReportedArgs, IWidgetAnalyticsInfoReportedArgs_Impl, IWidgetContext,
    IWidgetContext_Impl, IWidgetCustomizationRequestedArgs, IWidgetCustomizationRequestedArgs_Impl,
    IWidgetErrorInfoReportedArgs, IWidgetErrorInfoReportedArgs_Impl, IWidgetMessageReceivedArgs,
    IWidgetMessageReceivedArgs_Impl, IWidgetProvider, IWidgetProvider2, IWidgetProviderAnalytics,
    IWidgetProviderErrors, IWidgetProviderMessage,
};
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

/// Arguments holding the context and one string.
macro_rules! arguments {
    ($implementation:ident, $trait:ident, $method:ident, $text:literal) => {
        impl $trait for $implementation {
            unsafe fn get_iids(&self, _count: *mut u32, _ids: *mut *mut GUID) -> HRESULT {
                E_NOTIMPL
            }

            unsafe fn get_runtime_class_name(&self, _name: *mut HSTRING) -> HRESULT {
                E_NOTIMPL
            }

            unsafe fn get_trust_level(&self, _level: *mut i32) -> HRESULT {
                E_NOTIMPL
            }

            unsafe fn widget_context(&self, value: *mut Option<IWidgetContext>) -> HRESULT {
                if value.is_null() {
                    return E_POINTER;
                }

                // SAFETY: checked above; COM passes an empty out pointer
                unsafe { value.write(Some(Context.into())) };
                S_OK
            }

            unsafe fn $method(&self, value: *mut HSTRING) -> HRESULT {
                // SAFETY: COM passes an empty out string
                unsafe { give(value, $text) }
            }
        }
    };
}

named!(
    CustomizationName,
    CustomizationName_Vtbl,
    0x4a2e_91c7_5b0d_4e38_8f12_a6d3_09bc_7e51,
    "Microsoft.Windows.Widgets.Providers.IWidgetCustomizationRequestedArgs"
);

#[implement(CustomizationName, IWidgetCustomizationRequestedArgs)]
struct Customization;

named!(
    AnalyticsName,
    AnalyticsName_Vtbl,
    0x93b5_0c6e_2f47_4d91_a08c_5e1b_d724_3a6f,
    "Microsoft.Windows.Widgets.Providers.IWidgetAnalyticsInfoReportedArgs"
);

#[implement(AnalyticsName, IWidgetAnalyticsInfoReportedArgs)]
struct Analytics;

named!(
    FailureName,
    FailureName_Vtbl,
    0xc81f_6d24_7a93_40b5_92e7_1f4c_8ab0_5d23,
    "Microsoft.Windows.Widgets.Providers.IWidgetErrorInfoReportedArgs"
);

#[implement(FailureName, IWidgetErrorInfoReportedArgs)]
struct Failure;

named!(
    MessageName,
    MessageName_Vtbl,
    0x5f1a_83d2_c6b4_4709_b2e5_9d30_7a1c_48f6,
    "Microsoft.Windows.Widgets.Providers.IWidgetMessageReceivedArgs"
);

#[implement(MessageName, IWidgetMessageReceivedArgs)]
struct Message;

arguments!(
    Message_Impl,
    IWidgetMessageReceivedArgs_Impl,
    message,
    "from the page"
);

arguments!(
    Customization_Impl,
    IWidgetCustomizationRequestedArgs_Impl,
    custom_state,
    "kept state"
);

arguments!(
    Analytics_Impl,
    IWidgetAnalyticsInfoReportedArgs_Impl,
    analytics_json,
    r#"{"seen":1}"#
);

arguments!(
    Failure_Impl,
    IWidgetErrorInfoReportedArgs_Impl,
    error_json,
    r#"{"failed":true}"#
);

pub(super) fn pin_and_unpin(id: GUID) -> Outcome<()> {
    // SAFETY: COM is initialised and no aggregation is asked for
    let provider: IWidgetProvider =
        unsafe { CoCreateInstance(&raw const id, None, CLSCTX_LOCAL_SERVER) }?;
    let context: IWidgetContext = Context.into();
    // SAFETY: both interfaces are live
    unsafe { provider.create_widget(Ref::from(&context)) }.ok()?;
    let customizable: IWidgetProvider2 = provider.cast()?;
    let customization: IWidgetCustomizationRequestedArgs = Customization.into();
    // SAFETY: both interfaces are live
    unsafe { customizable.on_customization_requested(Ref::from(&customization)) }.ok()?;
    let messaging: IWidgetProviderMessage = provider.cast()?;
    let message: IWidgetMessageReceivedArgs = Message.into();
    // SAFETY: as above
    unsafe { messaging.on_message_received(Ref::from(&message)) }.ok()?;
    let analytics: IWidgetProviderAnalytics = provider.cast()?;
    let report: IWidgetAnalyticsInfoReportedArgs = Analytics.into();
    // SAFETY: as above
    unsafe { analytics.on_analytics_info_reported(Ref::from(&report)) }.ok()?;
    let errors: IWidgetProviderErrors = provider.cast()?;
    let failure: IWidgetErrorInfoReportedArgs = Failure.into();
    // SAFETY: as above
    unsafe { errors.on_error_info_reported(Ref::from(&failure)) }.ok()?;
    let widget = ManuallyDrop::new(HSTRING::from(WIDGET_ID));
    let state = ManuallyDrop::new(HSTRING::from("kept state"));
    // SAFETY: the callee only borrows the strings; this short-lived process leaks them
    let deleted = unsafe { provider.delete_widget(widget, state) };
    deleted.ok()?;
    Ok(())
}
