import { serveClass } from "#src/app/com-server/link.js";
import { parseWidgetRequest, WidgetRequestKind } from "./widget-protocol.ts";
import type {
  WidgetAction,
  WidgetAnalytics,
  WidgetCustomization,
  WidgetDeactivated,
  WidgetDeleted,
  WidgetError,
  WidgetMessage,
  WidgetRequest,
  WidgetShown
} from "./widget-protocol.ts";
import { publishWidget, sendWidgetMessage } from "./widget-publish.ts";
import type { WidgetContent, WidgetUpdate } from "./widget-publish.ts";
import { reportUiError } from "#src/runtime/ui-errors.js";

export { publishWidget, sendWidgetMessage };
export { WidgetRequestKind, WidgetSize } from "./widget-protocol.ts";
export type {
  WidgetAction,
  WidgetAnalytics,
  WidgetCustomization,
  WidgetDeactivated,
  WidgetDeleted,
  WidgetError,
  WidgetMessage,
  WidgetShown
} from "./widget-protocol.ts";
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

  /** The user chose to customise; return the card that edits the widget's settings. */
  onCustomize?(request: WidgetCustomization): ContentResult;

  /** Usage reported by the board; a closed app is not started for it. */
  onAnalytics?(request: WidgetAnalytics): void | Promise<void>;

  /** A failure to show a widget; a closed app is not started for it. */
  onError?(request: WidgetError): void | Promise<void>;

  /** The page of a web widget posted a message; answer with `sendWidgetMessage`. */
  onMessage?(request: WidgetMessage): void | Promise<void>;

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
    case WidgetRequestKind.CUSTOMIZE: {
      return handlers.onCustomize?.(request);
    }
    case WidgetRequestKind.ANALYTICS: {
      await handlers.onAnalytics?.(request);
      return undefined;
    }
    case WidgetRequestKind.ERROR: {
      await handlers.onError?.(request);
      return undefined;
    }
    case WidgetRequestKind.MESSAGE: {
      await handlers.onMessage?.(request);
      return undefined;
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
