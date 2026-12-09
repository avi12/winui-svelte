import { DomErrorName, domException } from "#src/web-apis/events/dom-exception.js";
import { HandlerEventTarget } from "#src/web-apis/events/event-handlers.js";
import type { WindowPageBackend } from "#src/web-apis/window/page/backend.js";
import { type PageBackend, type PageSnapshot, type PageWindow, WindowState } from "#src/web-apis/window/page/types.js";

const VISIBLE = "visible";

const HIDDEN = "hidden";

const EVENT_VISIBILITY = "visibilitychange";

const EVENT_FREEZE = "freeze";

const EVENT_RESUME = "resume";

const EVENT_FULLSCREEN = "fullscreenchange";

const EVENT_FULLSCREEN_ERROR = "fullscreenerror";

const DOCUMENT_HANDLERS = ["onvisibilitychange", "onfullscreenchange", "onfullscreenerror", "onfreeze", "onresume"] as const;

const WINDOW_HANDLERS = ["onfocus", "onblur", "onbeforeunload", "onpagehide", "onunload"] as const;

/** An event target whose `on...` properties other code can reach. */
export class PageEvents extends HandlerEventTarget {
  handlerFor(type: string) {
    return this.getHandler(type);
  }

  assign({ type, handler }: {
    type: string;
    handler: EventListener | null;
  }) {
    this.setHandler({
      type,
      handler
    });
  }
}

/**
 * The state of the installed page APIs.
 *
 */
export interface PageContext {
  readonly backend: PageBackend;
  readonly documentEvents: PageEvents;
  readonly windowEvents: PageEvents;
  snapshot: PageSnapshot;
  fullscreenElement: object | null;
}

let context: PageContext | undefined;

/** Replaces this module's `context`. */
export function setContext(value: PageContext | undefined) {
  context = value;
}

let defaultBackend: WindowPageBackend | undefined;

/** Replaces this module's `defaultBackend`. */
export function setDefaultBackend(value: WindowPageBackend | undefined) {
  defaultBackend = value;
}

function requireContext() {
  if (!context) {
    throw domException({
      name: DomErrorName.INVALID_STATE,
      message: "The page is not installed: call installPage() first"
    });
  }

  return context;
}

/**
 * Tells the installed page API which window it is: call it with the handle
 * `bind:handle` gives on `<Window>`. A page has one window; calling it again
 * switches to the new one.
 *
 * @param handle - The window the page's visibility, focus, fullscreen and title are about.
 * @returns A function that stops following the window.
 * @throws {DOMException} When `installPage` has not run, or was given its own backend.
 */
export function usePageWindow(handle: PageWindow) {
  requireContext();

  if (!defaultBackend) {
    throw domException({
      name: DomErrorName.INVALID_STATE,
      message: "The page API was installed with a backend of its own: it has no window to follow"
    });
  }

  return defaultBackend.attach(handle);
}

function dispatchOn({ target, type }: {
  target: EventTarget;
  type: string;
}) {
  target.dispatchEvent(new Event(type));
}

// Hidden for the page API also means the display is off.
function isPageVisible(snapshot: PageSnapshot) {
  return snapshot.isVisible && snapshot.isDisplayOn;
}

/**
 * Reads the window again and fires the events of what changed.
 *
 */
export function refresh() {
  const known = requireContext();
  const previous = known.snapshot;
  const next = known.backend.read();
  known.snapshot = next;
  const hasBeenFullscreen = previous.state === WindowState.FULLSCREEN;
  const isFullscreen = next.state === WindowState.FULLSCREEN;
  const hasLeftFullscreen = hasBeenFullscreen && !isFullscreen;
  if (hasLeftFullscreen) {
    known.fullscreenElement = null;
  }

  const isVisibilityChanged = isPageVisible(previous) !== isPageVisible(next);
  if (isVisibilityChanged) {
    dispatchOn({
      target: known.documentEvents,
      type: EVENT_VISIBILITY
    });
  }

  const hasResumed = next.resumeCount > previous.resumeCount;
  if (hasResumed) {
    // A sleep stops the process, so the wake is all that is seen of it: the pair arrives together.
    for (const type of [EVENT_FREEZE, EVENT_RESUME]) {
      dispatchOn({
        target: known.documentEvents,
        type
      });
    }
  }

  const isFullscreenChanged = hasBeenFullscreen !== isFullscreen;
  if (isFullscreenChanged) {
    dispatchOn({
      target: known.documentEvents,
      type: EVENT_FULLSCREEN
    });
  }

  const isFocusChanged = previous.isFocused !== next.isFocused;
  if (isFocusChanged) {
    dispatchOn({
      target: known.windowEvents,
      type: next.isFocused ? "focus" : "blur"
    });
  }
}

/**
 * Fires the events that precede closing.
 *
 */
export function closing() {
  const event = new Event("beforeunload", { cancelable: true });
  requireContext().windowEvents.dispatchEvent(event);
  return event.defaultPrevented;
}

/**
 * Fires the events of a closed window.
 *
 */
export function closed() {
  const { windowEvents } = requireContext();
  dispatchOn({
    target: windowEvents,
    type: "pagehide"
  });
  dispatchOn({
    target: windowEvents,
    type: "unload"
  });
}

function setWindowState(state: WindowState) {
  const known = requireContext();
  known.backend.setState(state);
  refresh();
  const isReached = known.snapshot.state === state;
  if (isReached) {
    return Promise.resolve();
  }

  dispatchOn({
    target: known.documentEvents,
    type: EVENT_FULLSCREEN_ERROR
  });
  return Promise.reject(new TypeError(`The window could not change to ${state}`));
}

/**
 * Puts the window in full screen.
 *
 */
export function requestFullscreen(element: object) {
  const known = requireContext();
  known.fullscreenElement = element;
  const isFullscreen = known.snapshot.state === WindowState.FULLSCREEN;
  if (isFullscreen) {
    return Promise.resolve();
  }

  return setWindowState(WindowState.FULLSCREEN).catch((error: unknown) => {
    known.fullscreenElement = null;
    throw error;
  });
}

function exitFullscreen() {
  const isFullscreen = requireContext().snapshot.state === WindowState.FULLSCREEN;
  if (!isFullscreen) {
    return Promise.reject(new TypeError("The document is not in fullscreen"));
  }

  return setWindowState(WindowState.NORMAL);
}

function accessorsFor({ events, names }: {
  events: PageEvents;
  names: readonly string[];
}) {
  return Object.fromEntries(
    names.map(name => [name, {
      get: () => events.handlerFor(name.slice("on".length)),
      set: (handler: EventListener | null) => events.assign({
        type: name.slice("on".length),
        handler
      }),
      configurable: true
    }])
  );
}

function eventMethods(events: PageEvents) {
  return {
    addEventListener: {
      value: events.addEventListener.bind(events)
    },
    removeEventListener: {
      value: events.removeEventListener.bind(events)
    },
    dispatchEvent: {
      value: events.dispatchEvent.bind(events)
    }
  };
}

/**
 * The members the install adds to document.
 *
 */
export function documentMembers(known: PageContext) {
  return {
    ...eventMethods(known.documentEvents),
    ...accessorsFor({
      events: known.documentEvents,
      names: DOCUMENT_HANDLERS
    }),
    visibilityState: {
      get: () => isPageVisible(known.snapshot) ? VISIBLE : HIDDEN
    },
    hidden: {
      get: () => !isPageVisible(known.snapshot)
    },
    hasFocus: {
      value: () => known.snapshot.isFocused
    },
    fullscreenEnabled: {
      value: true
    },
    fullscreenElement: {
      get: () => known.fullscreenElement
    },
    exitFullscreen: {
      value: exitFullscreen
    },
    title: {
      get: () => known.snapshot.title,
      set(title: string) {
        known.backend.setTitle(title);
        refresh();
      }
    },
    windowState: {
      get: () => known.snapshot.state
    },
    requestWindowState: {
      value: setWindowState
    }
  } satisfies PropertyDescriptorMap;
}

/**
 * The members the install adds to window.
 *
 */
export function windowMembers(known: PageContext) {
  return {
    ...eventMethods(known.windowEvents),
    ...accessorsFor({
      events: known.windowEvents,
      names: WINDOW_HANDLERS
    }),
    closed: {
      get: () => known.snapshot.isClosed
    },
    close: {
      value: () => known.backend.close()
    },
    open: {
      value(url?: string | URL) {
        const isAddress = url !== undefined && String(url) !== "";
        if (isAddress) {
          known.backend.open(String(url));
        }

        return null;
      }
    }
  } satisfies PropertyDescriptorMap;
}

/**
 * Defines members on a target and returns how to undo it.
 *
 */
export function defineMembers({ target, members }: {
  target: object;
  members: PropertyDescriptorMap;
}) {
  const names = Object.keys(members);
  const previous = names.map(name => [name, Object.getOwnPropertyDescriptor(target, name)] as const);
  Object.defineProperties(
    target, Object.fromEntries(
      Object.entries(members).map(([name, descriptor]) => [name, {
        configurable: true,
        ...descriptor
      }])
    )
  );
  return () => {
    for (const [name, descriptor] of previous) {
      const isNew = descriptor === undefined;
      if (isNew) {
        Reflect.deleteProperty(target, name);
      } else {
        Object.defineProperty(target, name, descriptor);
      }
    }
  };
}
