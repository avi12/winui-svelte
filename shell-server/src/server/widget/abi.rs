//! The parts of `Microsoft.Windows.Widgets.Providers` the provider uses, declared
//! by hand, with the ids and method order of the `.winmd`. Each is a `WinRT`
//! interface, so the three `IInspectable` slots come first.
#![expect(
    clippy::transmute_ptr_to_ptr,
    reason = "emitted by the interface macro"
)]
use std::mem::ManuallyDrop;

use windows::core::{interface, IUnknown, IUnknown_Vtbl, Ref, GUID, HRESULT, HSTRING};

#[interface("903c518b-40bc-5bc6-88f7-af9d81c0cdc1")]
pub(super) unsafe trait IWidgetContext: IUnknown {
    pub(super) unsafe fn get_iids(&self, count: *mut u32, ids: *mut *mut GUID) -> HRESULT;
    pub(super) unsafe fn get_runtime_class_name(&self, name: *mut HSTRING) -> HRESULT;
    pub(super) unsafe fn get_trust_level(&self, level: *mut i32) -> HRESULT;
    pub(super) unsafe fn widget_id(&self, value: *mut HSTRING) -> HRESULT;
    pub(super) unsafe fn definition_id(&self, value: *mut HSTRING) -> HRESULT;
    pub(super) unsafe fn size(&self, value: *mut i32) -> HRESULT;
}

#[interface("2c226d54-2252-576b-a197-370b28d25c2f")]
pub(super) unsafe trait IWidgetContextChangedArgs: IUnknown {
    pub(super) unsafe fn get_iids(&self, count: *mut u32, ids: *mut *mut GUID) -> HRESULT;
    pub(super) unsafe fn get_runtime_class_name(&self, name: *mut HSTRING) -> HRESULT;
    pub(super) unsafe fn get_trust_level(&self, level: *mut i32) -> HRESULT;
    pub(super) unsafe fn widget_context(&self, value: *mut Option<IWidgetContext>) -> HRESULT;
}

#[interface("c593cc57-04b9-52ca-88ad-46fea21ea340")]
pub(super) unsafe trait IWidgetActionInvokedArgs: IUnknown {
    pub(super) unsafe fn get_iids(&self, count: *mut u32, ids: *mut *mut GUID) -> HRESULT;
    pub(super) unsafe fn get_runtime_class_name(&self, name: *mut HSTRING) -> HRESULT;
    pub(super) unsafe fn get_trust_level(&self, level: *mut i32) -> HRESULT;
    pub(super) unsafe fn widget_context(&self, value: *mut Option<IWidgetContext>) -> HRESULT;
    pub(super) unsafe fn verb(&self, value: *mut HSTRING) -> HRESULT;
    pub(super) unsafe fn data(&self, value: *mut HSTRING) -> HRESULT;
    pub(super) unsafe fn custom_state(&self, value: *mut HSTRING) -> HRESULT;
}

#[interface("41dea311-dd9b-5b8b-b493-3a30552116b8")]
pub(super) unsafe trait IWidgetCustomizationRequestedArgs: IUnknown {
    pub(super) unsafe fn get_iids(&self, count: *mut u32, ids: *mut *mut GUID) -> HRESULT;
    pub(super) unsafe fn get_runtime_class_name(&self, name: *mut HSTRING) -> HRESULT;
    pub(super) unsafe fn get_trust_level(&self, level: *mut i32) -> HRESULT;
    pub(super) unsafe fn widget_context(&self, value: *mut Option<IWidgetContext>) -> HRESULT;
    pub(super) unsafe fn custom_state(&self, value: *mut HSTRING) -> HRESULT;
}

#[interface("1d9e5fb5-2bce-5350-87b1-d63199526639")]
pub(super) unsafe trait IWidgetAnalyticsInfoReportedArgs: IUnknown {
    pub(super) unsafe fn get_iids(&self, count: *mut u32, ids: *mut *mut GUID) -> HRESULT;
    pub(super) unsafe fn get_runtime_class_name(&self, name: *mut HSTRING) -> HRESULT;
    pub(super) unsafe fn get_trust_level(&self, level: *mut i32) -> HRESULT;
    pub(super) unsafe fn widget_context(&self, value: *mut Option<IWidgetContext>) -> HRESULT;
    pub(super) unsafe fn analytics_json(&self, value: *mut HSTRING) -> HRESULT;
}

#[interface("30efa627-b21f-55d5-b91a-b23b4aa13645")]
pub(super) unsafe trait IWidgetErrorInfoReportedArgs: IUnknown {
    pub(super) unsafe fn get_iids(&self, count: *mut u32, ids: *mut *mut GUID) -> HRESULT;
    pub(super) unsafe fn get_runtime_class_name(&self, name: *mut HSTRING) -> HRESULT;
    pub(super) unsafe fn get_trust_level(&self, level: *mut i32) -> HRESULT;
    pub(super) unsafe fn widget_context(&self, value: *mut Option<IWidgetContext>) -> HRESULT;
    pub(super) unsafe fn error_json(&self, value: *mut HSTRING) -> HRESULT;
}

#[interface("2261cb2b-c741-5f96-9adb-fb3a7667bcb6")]
pub(super) unsafe trait IWidgetMessageReceivedArgs: IUnknown {
    pub(super) unsafe fn get_iids(&self, count: *mut u32, ids: *mut *mut GUID) -> HRESULT;
    pub(super) unsafe fn get_runtime_class_name(&self, name: *mut HSTRING) -> HRESULT;
    pub(super) unsafe fn get_trust_level(&self, level: *mut i32) -> HRESULT;
    pub(super) unsafe fn widget_context(&self, value: *mut Option<IWidgetContext>) -> HRESULT;
    pub(super) unsafe fn message(&self, value: *mut HSTRING) -> HRESULT;
}

// The string arguments stay the caller's, so they are never dropped here
#[interface("5c5774cc-72a0-452d-b9ed-075c0dd25eed")]
pub(super) unsafe trait IWidgetProvider: IUnknown {
    pub(super) unsafe fn get_iids(&self, count: *mut u32, ids: *mut *mut GUID) -> HRESULT;
    pub(super) unsafe fn get_runtime_class_name(&self, name: *mut HSTRING) -> HRESULT;
    pub(super) unsafe fn get_trust_level(&self, level: *mut i32) -> HRESULT;
    pub(super) unsafe fn create_widget(&self, context: Ref<'_, IWidgetContext>) -> HRESULT;
    pub(super) unsafe fn delete_widget(
        &self,
        id: ManuallyDrop<HSTRING>,
        custom_state: ManuallyDrop<HSTRING>,
    ) -> HRESULT;
    pub(super) unsafe fn on_action_invoked(
        &self,
        arguments: Ref<'_, IWidgetActionInvokedArgs>,
    ) -> HRESULT;
    pub(super) unsafe fn on_widget_context_changed(
        &self,
        arguments: Ref<'_, IWidgetContextChangedArgs>,
    ) -> HRESULT;
    pub(super) unsafe fn activate(&self, context: Ref<'_, IWidgetContext>) -> HRESULT;
    pub(super) unsafe fn deactivate(&self, id: ManuallyDrop<HSTRING>) -> HRESULT;
}

#[interface("38c3a963-dd93-479d-9276-04bf84ee1816")]
pub(super) unsafe trait IWidgetProvider2: IUnknown {
    pub(super) unsafe fn get_iids(&self, count: *mut u32, ids: *mut *mut GUID) -> HRESULT;
    pub(super) unsafe fn get_runtime_class_name(&self, name: *mut HSTRING) -> HRESULT;
    pub(super) unsafe fn get_trust_level(&self, level: *mut i32) -> HRESULT;
    pub(super) unsafe fn on_customization_requested(
        &self,
        arguments: Ref<'_, IWidgetCustomizationRequestedArgs>,
    ) -> HRESULT;
}

#[interface("661985a5-d187-482d-9eef-6fda05d21845")]
pub(super) unsafe trait IWidgetProviderAnalytics: IUnknown {
    pub(super) unsafe fn get_iids(&self, count: *mut u32, ids: *mut *mut GUID) -> HRESULT;
    pub(super) unsafe fn get_runtime_class_name(&self, name: *mut HSTRING) -> HRESULT;
    pub(super) unsafe fn get_trust_level(&self, level: *mut i32) -> HRESULT;
    pub(super) unsafe fn on_analytics_info_reported(
        &self,
        arguments: Ref<'_, IWidgetAnalyticsInfoReportedArgs>,
    ) -> HRESULT;
}

#[interface("90c1b5f0-0d3a-4ac6-abb7-c97b367b8fcc")]
pub(super) unsafe trait IWidgetProviderErrors: IUnknown {
    pub(super) unsafe fn get_iids(&self, count: *mut u32, ids: *mut *mut GUID) -> HRESULT;
    pub(super) unsafe fn get_runtime_class_name(&self, name: *mut HSTRING) -> HRESULT;
    pub(super) unsafe fn get_trust_level(&self, level: *mut i32) -> HRESULT;
    pub(super) unsafe fn on_error_info_reported(
        &self,
        arguments: Ref<'_, IWidgetErrorInfoReportedArgs>,
    ) -> HRESULT;
}

#[interface("ea4dc186-9e24-4b35-a5ef-a9f5df72d6ac")]
pub(super) unsafe trait IWidgetProviderMessage: IUnknown {
    pub(super) unsafe fn get_iids(&self, count: *mut u32, ids: *mut *mut GUID) -> HRESULT;
    pub(super) unsafe fn get_runtime_class_name(&self, name: *mut HSTRING) -> HRESULT;
    pub(super) unsafe fn get_trust_level(&self, level: *mut i32) -> HRESULT;
    pub(super) unsafe fn on_message_received(
        &self,
        arguments: Ref<'_, IWidgetMessageReceivedArgs>,
    ) -> HRESULT;
}
