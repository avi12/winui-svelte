import { roInitialize } from "@microsoft/dynwinrt";
import { WidgetManager } from "#winui/microsoft/windows/widgets/providers/WidgetManager";
import { WidgetUpdateRequestOptions } from "#winui/microsoft/windows/widgets/providers/WidgetUpdateRequestOptions";

/** What a widget shows. */
export interface WidgetContent {
  /** An Adaptive Card template, as JSON. */
  readonly template: string;

  /** The data the template binds to, as JSON. */
  readonly data: string;

  /** A string Windows keeps for the widget and hands back with its requests. */
  readonly customState: string;
}

/** The content of one pinned widget. */
export interface WidgetUpdate extends WidgetContent {
  readonly widgetId: string;
}

/**
 * Shows new content in a pinned widget; the app needs a package identity.
 *
 * @param update - The widget and what it shows.
 */
export function publishWidget({ widgetId, template, data, customState }: WidgetUpdate) {
  roInitialize();
  const options = new WidgetUpdateRequestOptions(widgetId);
  options.template = template;
  options.data = data;
  options.customState = customState;
  WidgetManager.getDefault().updateWidget(options);
}

/**
 * Posts a message to the page of a pinned web widget; the app needs a package identity.
 *
 * @param options - The widget and the message.
 */
export function sendWidgetMessage({ widgetId, message }: {
  readonly widgetId: string;
  readonly message: string;
}) {
  roInitialize();
  WidgetManager.getDefault().sendMessageToContent(widgetId, message);
}
