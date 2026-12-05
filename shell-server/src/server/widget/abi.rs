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
