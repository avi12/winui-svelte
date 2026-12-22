import { guarded } from "#src/runtime/ui-errors.js";

// The messages of the UI thread's queue, whether posted to a window or to the
// thread: a hotkey (`WM_HOTKEY`) belongs to no window, so no window procedure
// ever sees it. The pump (native.ts) offers every message it takes to these
// hooks before the content and the window; a hook that returns true has handled
// the message. A message that is sent (`SendMessageW`) goes straight to the
// window procedure and never passes here.
// One list per thread, whichever copy of this module asks (see ui-timers.ts).

/** A message taken off the thread's queue. */
export interface ThreadMessage {
  /** The window it was posted to; 0n for a thread message. */
  readonly hwnd: bigint;
  /** The message's number, such as `WM_APP` (0x8000) and up for an app's own. */
  readonly id: number;
  /** The first value that came with it, as Windows passes it. */
  readonly wParam: bigint;
  /** The second value that came with it. */
  readonly lParam: bigint;
}

/** Looks at a message before it is dispatched; true when it handled the message, which is then dropped. */
export type MessageHook = (message: ThreadMessage) => boolean;

const SHARED_KEY = Symbol.for("winui-svelte.message-hooks");

function hooksOfThread() {
  const existing: unknown = Object.getOwnPropertyDescriptor(globalThis, SHARED_KEY)?.value;
  const isShared = existing instanceof Set;
  if (isShared) {
    return existing;
  }

  const created = new Set<MessageHook>();
  Object.defineProperty(globalThis, SHARED_KEY, { value: created });
  return created;
}

/**
 * Adds a hook to this thread's pump, which hears the messages posted to the
 * thread's windows and to the thread itself, never the ones another program or
 * Windows sends (`SendMessageW`). It is called for every message the pump
 * takes, so it must return false at once for the ones it does not know. What it
 * throws goes to `onUiError`, and the message goes on as if it had returned
 * false.
 *
 * @param hook - The hook.
 * @returns A function that takes the hook away again.
 */
export function addMessageHook(hook: MessageHook) {
  const hooks = hooksOfThread();
  const added = guarded({
    origin: "a message hook",
    callback: hook
  });
  hooks.add(added);
  return () => {
    hooks.delete(added);
  };
}

/**
 * Offers `message` to the hooks in the order they were added.
 *
 * @param message - The message taken.
 * @returns True when a hook handled it.
 */
export function runMessageHooks(message: ThreadMessage) {
  for (const hook of hooksOfThread()) {
    const isHandled = hook(message);
    if (isHandled) {
      return true;
    }
  }

  return false;
}
