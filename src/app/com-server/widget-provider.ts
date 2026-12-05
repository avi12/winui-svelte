import { serveClass } from "./link.ts";
import { parseWidgetRequest, WidgetRequestKind } from "./widget-protocol.ts";
import type { WidgetAction, WidgetDeactivated, WidgetDeleted, WidgetRequest, WidgetShown } from "./widget-protocol.ts";
import { publishWidget } from "./widget-publish.ts";
import type { WidgetContent, WidgetUpdate } from "./widget-publish.ts";
import { reportUiError } from "#src/ui-errors.js";

export { publishWidget };
export { WidgetRequestKind, WidgetSize } from "./widget-protocol.ts";
export type { WidgetAction, WidgetDeactivated, WidgetDeleted, WidgetShown } from "./widget-protocol.ts";
export type { WidgetContent, WidgetUpdate };

type ContentResult = WidgetContent | undefined | Promise<WidgetContent | undefined>;

/** What an app does for its widgets. */
export interface WidgetProviderHandlers {
  /** A widget needs its content; what is returned is published. */
  content(request: WidgetShown): ContentResult;

  /** The user chose an action; returned content is published. */
  onAction?(request: WidgetAction): ContentResult;

  onDelete?(request: WidgetDeleted): void | Promise<void>;

  onDeactivate?(request: WidgetDeactivated): void | Promise<void>;

  /** Replaces how content reaches Windows. */
  publish?(update: WidgetUpdate): void;
}

async function contentFor({ request, handlers }: {
  request: WidgetRequest;
  handlers: WidgetProviderHandlers;
}) {
  switch (request.kind) {
    case WidgetRequestKind.DELETE: {
      await handlers.onDelete?.(request);
      return undefined;
    }
    case WidgetRequestKind.DEACTIVATE: {
      await handlers.onDeactivate?.(request);
      return undefined;
    }
    case WidgetRequestKind.ACTION: {
      return handlers.onAction?.(request);
    }
    default: {
      return handlers.content(request);
    }
  }
}

async function handle({ request, handlers }: {
  request: WidgetRequest;
  handlers: WidgetProviderHandlers;
}) {
  try {
    const content = await contentFor({
      request,
      handlers
    });
    if (!content) {
      return;
    }

    const update = {
      ...content,
      widgetId: request.widgetId
    };
    if (handlers.publish) {
      handlers.publish(update);
      return;
    }

    publishWidget(update);
  } catch (error) {
    reportUiError({
      error,
      origin: "widget"
    });
  }
}

/**
 * The reply to each request line of a widget provider.
 *
 * @param handlers - What the app does.
 * @returns An answer that replies at once and runs the handler afterwards.
 */
export function widgetAnswer(handlers: WidgetProviderHandlers) {
  return (fields: readonly string[]) => {
    const request = parseWidgetRequest(fields);
    // After the reply: the server must not wait for what the app does
    setImmediate(handle, {
      request,
      handlers
    });
    return "ok";
  };
}

/**
 * Provides the widgets of a package's manifest; call this during startup.
 * Calling it again for the same class replaces the handlers, so a hot swap
 * needs no restart.
 *
 * @param options - The provider's `classId` and what it does.
 * @returns A handle whose `close` stops answering.
 */
export function serveWidgetProvider({ classId, ...handlers }: WidgetProviderHandlers & { readonly classId: string }) {
  return serveClass({
    classId,
    answer: widgetAnswer(handlers)
  });
}
