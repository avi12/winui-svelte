import type { PrintContent, PrintHost, PrintWindow } from "./print-types.ts";
import { showWindowsPrintDialog } from "./print-windows.ts";
import { defineProperty } from "#src/web-apis/install.js";
import { windowEvents } from "#src/web-apis/window/window-events.js";

export { PrintOutcome } from "./print-types.ts";
export type { PrintContent, PrintHost, PrintLayout, PrintPage, PrintWindow } from "./print-types.ts";

/** What printing takes. */
export interface PrintOptions {
  readonly window: PrintWindow;
  readonly content: PrintContent;

  /** Stands in for Windows' dialog; the tests give one. */
  readonly host?: PrintHost;
}

/**
 * Opens the system print dialog, with a preview of the pages the app draws.
 * It needs the window's UI thread and the Win2D bindings.
 *
 * @param options - The window to print from and the pages.
 * @returns How the dialog ended.
 */
export async function printPages({ window, content, host = showWindowsPrintDialog }: PrintOptions) {
  return host({
    window,
    content
  });
}

/**
 * Defines `print()` on the global scope, as `window.print()`: it opens the
 * dialog and fires `beforeprint` before it and `afterprint` after it. A call
 * while the dialog is open does nothing, and a failure is logged.
 *
 * @param options - The window to print from and the pages.
 * @returns The function that removes it again.
 */
export function installPrint(options: PrintOptions) {
  const events = windowEvents();
  let isOpen = false;
  async function open() {
    isOpen = true;
    try {
      events.dispatch(new Event("beforeprint"));
      await printPages(options);
    } catch (error) {
      console.error(error);
    } finally {
      isOpen = false;
      events.dispatch(new Event("afterprint"));
    }
  }

  const uninstall = defineProperty({
    name: "print",
    value() {
      if (!isOpen) {
        void open();
      }
    }
  });
  return () => {
    uninstall();
    events.uninstall();
  };
}
