import { Route } from "./spike-log.ts";
import type { SpikeEntry, SpikeWindow } from "./spike-log.ts";
import { COPILOT_KEY_MESSAGE } from "#src/app/copilot-key/copilot-key.js";
import { createNativeCallback, POINTER, U32 } from "winui-svelte/native-callback";
import { bindDll } from "winui-svelte/win32";
import { addMessageHook } from "winui-svelte/window/message-hooks";
import type { ThreadMessage } from "winui-svelte/window/message-hooks";

// Listens to a window in both places a message can show up: the thread's
// queue, where only a posted one passes, and the window's procedure, where
// both a posted and a sent one end up. A message the procedure gets that the
// queue did not hold was sent.

const SUBCLASS_ID = 1n;
const PARAMETER_BITS = 32;

function calls() {
  return {
    ...bindDll({
      dll: "comctl32.dll",
      functions: {
        subclass: ["SetWindowSubclass", [POINTER, POINTER, POINTER, POINTER], "i32"],
        unsubclass: ["RemoveWindowSubclass", [POINTER, POINTER, POINTER], "i32"],
        next: ["DefSubclassProc", [POINTER, U32, POINTER, POINTER], POINTER]
      }
    }),
    ...bindDll({
      dll: "user32.dll",
      functions: {
        create: ["CreateWindowExW", [U32, POINTER, POINTER, U32, "i32", "i32", "i32", "i32", POINTER, POINTER, POINTER, POINTER], POINTER],
        destroy: ["DestroyWindow", [POINTER], "i32"],
        isInSendMessage: ["InSendMessage", [], "i32"]
      }
    })
  };
}

/** A top-level window that is never shown, as a tray app has one. */
export function createHiddenWindow() {
  const user32 = calls();
  const hwnd = user32.create(0, "STATIC", "Copilot key spike (hidden)", 0, 0, 0, 0, 0, null, null, null, null);
  return {
    hwnd,
    destroy: () => user32.destroy(hwnd)
  };
}

/**
 * Reports the messages of a window: each one of the Copilot key, and any other once for its number.
 *
 * @param options - The window, its name in the log, and what takes an entry.
 * @returns A function that stops listening.
 */
export function observeWindow({ hwnd, window, report }: {
  readonly hwnd: bigint;
  readonly window: SpikeWindow;
  readonly report: (entry: SpikeEntry) => void;
}) {
  const native = calls();
  const seen = new Set<string>();
  let queued: ThreadMessage | undefined;
  const removeHook = addMessageHook(message => {
    const isOurs = message.hwnd === hwnd;
    if (isOurs) {
      queued = message;
    }

    return false;
  });

  function takeRoute({ id, wParam, lParam }: Omit<ThreadMessage, "hwnd">) {
    const isPosted = queued?.id === id && queued.wParam === wParam && queued.lParam === lParam;
    if (isPosted) {
      queued = undefined;
    }

    return isPosted ? Route.POSTED : Route.SENT;
  }

  function note(message: Omit<ThreadMessage, "hwnd">) {
    const { id } = message;
    const route = takeRoute(message);
    const isKey = id === COPILOT_KEY_MESSAGE;
    if (isKey) {
      report({
        kind: "key",
        route,
        window,
        parameter: Number(BigInt.asUintN(PARAMETER_BITS, message.wParam)),
        isInSendMessage: native.isInSendMessage() !== 0
      });
      return;
    }

    const name = `${route} ${id}`;
    if (!seen.has(name)) {
      seen.add(name);
      report({
        kind: "other",
        route,
        window,
        id
      });
    }
  }

  const procedure = createNativeCallback({
    parameters: [POINTER, U32, POINTER, POINTER, POINTER, POINTER],
    handle(target, id, wParam, lParam) {
      note({
        id,
        wParam,
        lParam
      });
      return native.next(target, id, wParam, lParam);
    }
  });
  const isSubclassed = native.subclass(hwnd, procedure.address, SUBCLASS_ID, 0n) !== 0;
  if (!isSubclassed) {
    throw new Error("the window could not be subclassed");
  }

  return () => {
    removeHook();
    native.unsubclass(hwnd, procedure.address, SUBCLASS_ID);
    procedure.release();
  };
}
