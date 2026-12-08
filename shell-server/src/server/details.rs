//! What a trigger carried, as one line of JSON; the app's end is
//! `src/app/com-server/trigger-details.ts`.
use windows::core::{h, IInspectable, Interface, HSTRING};
use windows::Data::Json::{JsonObject, JsonValue};
use windows::Foundation::IPropertyValue;
use windows::Networking::PushNotifications::RawNotification;
use windows::UI::Notifications::{
    ToastHistoryChangedType, ToastNotificationActionTriggerDetail,
    ToastNotificationHistoryChangedTriggerDetail,
};

fn text(object: &JsonObject, key: &HSTRING, value: &HSTRING) -> windows::core::Result<()> {
    object.SetNamedValue(key, &JsonValue::CreateStringValue(value)?)
}

fn change_name(change: ToastHistoryChangedType) -> Option<&'static HSTRING> {
    match change {
        ToastHistoryChangedType::Cleared => Some(h!("cleared")),
        ToastHistoryChangedType::Removed => Some(h!("removed")),
        ToastHistoryChangedType::Expired => Some(h!("expired")),
        ToastHistoryChangedType::Added => Some(h!("added")),
        _ => None,
    }
}

fn toast_action(
    detail: &ToastNotificationActionTriggerDetail,
    object: &JsonObject,
) -> windows::core::Result<()> {
    text(object, h!("kind"), h!("toast-action"))?;
    text(object, h!("argument"), &detail.Argument()?)?;
    let inputs = JsonObject::new()?;
    for pair in detail.UserInput()? {
        let value = pair.Value()?.cast::<IPropertyValue>()?.GetString()?;
        text(&inputs, &pair.Key()?, &value)?;
    }
    object.SetNamedValue(h!("userInput"), &inputs)
}

/// The details of the triggers that have any; `None` for the others.
pub(crate) fn json(details: &IInspectable) -> windows::core::Result<Option<String>> {
    let object = JsonObject::new()?;
    if let Ok(raw) = details.cast::<RawNotification>() {
        text(&object, h!("kind"), h!("push-notification"))?;
        text(&object, h!("content"), &raw.Content()?)?;
    } else if let Ok(action) = details.cast::<ToastNotificationActionTriggerDetail>() {
        toast_action(&action, &object)?;
    } else if let Ok(history) = details.cast::<ToastNotificationHistoryChangedTriggerDetail>() {
        let Some(change) = change_name(history.ChangeType()?) else {
            return Ok(None);
        };
        text(&object, h!("kind"), h!("toast-history-changed"))?;
        text(&object, h!("change"), change)?;
    } else {
        return Ok(None);
    }
    Ok(Some(object.Stringify()?.to_string_lossy()))
}
