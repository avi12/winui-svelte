import { ElementNode } from "#src/renderer/tree/dom.js";
import { defineProperty } from "#src/web-apis/install.js";
import { WindowPageBackend } from "#src/web-apis/window/page/backend.js";
import {
  closed,
  closing,
  defineMembers,
  documentMembers,
  type PageContext,
  PageEvents,
  refresh,
  requestFullscreen,
  setContext,
  setDefaultBackend,
  windowMembers
} from "#src/web-apis/window/page/members.js";
import type { PageBackend, WindowState } from "#src/web-apis/window/page/types.js";

export type { PageBackend, PageListener, PageSnapshot, PageWindow } from "#src/web-apis/window/page/types.js";
export { WindowState } from "#src/web-apis/window/page/types.js";
export { WindowPageBackend } from "#src/web-apis/window/page/backend.js";
export { usePageWindow } from "#src/web-apis/window/page/members.js";

/** What `installPage` takes. */
export interface PageInstallOptions {
  /** The window; default: the one `usePageWindow` was given. */
  readonly backend?: PageBackend;
}

declare global {
  // The window-state extras join the standard document wherever this module is imported.
  interface Document {
    /** Page Lifecycle: the machine woke from sleep (always followed by `onresume`). */
    onfreeze: ((event: Event) => void) | null;

    /** Page Lifecycle: the machine woke from sleep. */
    onresume: ((event: Event) => void) | null;

    /** WinUI only: `normal`, `minimized`, `maximized`, `fullscreen` or `compact-overlay`. */
    readonly windowState?: WindowState;

    /**
     * WinUI only: puts the window in a state, including the compact overlay
     * (a small always-on-top window, Windows' picture in picture).
     */
    requestWindowState?(state: WindowState): Promise<void>;
  }
}

/**
 * Defines the page on the global scope: `document.visibilityState`, `hidden`,
 * `hasFocus()`, `visibilitychange`; the Page Lifecycle `freeze` and `resume` on
 * `document`, together, once per wake of the machine from sleep; the Fullscreen
 * API (`element.requestFullscreen()`, `document.fullscreenElement`,
 * `exitFullscreen()`, `fullscreenchange`); `document.title`;
 * `window` events (`focus`, `blur`, `beforeunload`, `pagehide`, `unload`),
 * `window.close()` and `window.open(url)` (hands the address to Windows; there is
 * no second window to return). The window is the one `usePageWindow` was given.
 * Hidden means minimized, hidden (to the tray) or the display turned off; fullscreen takes the whole
 * window, whatever element asked. A `beforeunload` listener keeps the window
 * open by calling `preventDefault()`, with no prompt. Beyond the web:
 * `document.windowState` and `document.requestWindowState(state)`, which also
 * reach the compact overlay.
 *
 * @param options - A window of your own, for a test.
 * @returns A function that removes the page again.
 */
export function installPage(options: PageInstallOptions = {}) {
  const windowBackend = new WindowPageBackend();
  const backend = options.backend ?? windowBackend;
  setDefaultBackend(options.backend === undefined ? windowBackend : undefined);
  const known: PageContext = {
    backend,
    documentEvents: new PageEvents(),
    windowEvents: new PageEvents(),
    snapshot: backend.read(),
    fullscreenElement: null
  };
  setContext(known);
  const stopListening = backend.subscribe({
    changed: refresh,
    closing,
    closed
  });
  const pageDocument = {};
  const hasDocument = typeof globalThis.document === "object";
  const target = hasDocument ? globalThis.document : pageDocument;
  const restores = [
    defineMembers({
      target,
      members: documentMembers(known)
    }),
    defineMembers({
      target: globalThis,
      members: windowMembers(known)
    }),
    defineProperty({
      name: "requestFullscreen",
      target: ElementNode.prototype,
      value(this: object) {
        return requestFullscreen(this);
      }
    })
  ];
  if (!hasDocument) {
    Object.defineProperty(globalThis, "document", {
      value: pageDocument,
      configurable: true,
      writable: true
    });
  }

  return () => {
    stopListening();
    for (const restore of restores.reverse()) {
      restore();
    }

    const isOurDocument = !hasDocument && globalThis.document === pageDocument;
    if (isOurDocument) {
      Reflect.deleteProperty(globalThis, "document");
    }

    setContext(undefined);
    setDefaultBackend(undefined);
  };
}
