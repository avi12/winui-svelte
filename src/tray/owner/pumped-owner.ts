import { createRelayProcedure, installRelayProcedure, meaningOf } from "./relay-procedure.ts";
import { CALLBACK_MESSAGE, createPolledOwner, createQueueReader } from "./tray-owner.ts";
import type { TrayOwner } from "./tray-owner.ts";
import { canRunMachineCode } from "#src/native-code/executable.js";
import { addMessageHook } from "#src/window/message-hooks.js";

interface PumpedWindow {
  readonly procedure: ReturnType<typeof createRelayProcedure>;
  unhook?: () => void;
}

/**
 * An owner window on a thread that runs this package's message pump (the UI thread): the pump's hooks
 * hear its messages. Polled on a processor other than x64.
 */
export function createPumpedOwner() {
  const plain = createPolledOwner();
  if (!canRunMachineCode()) {
    return plain;
  }

  const readQueue = createQueueReader();
  const windows = new Map<bigint, PumpedWindow>();
  const owner: TrayOwner = {
    create() {
      const hwnd = plain.create();
      const procedure = createRelayProcedure();
      installRelayProcedure({
        hwnd,
        procedure
      });
      windows.set(hwnd, { procedure });
      return hwnd;
    },
    destroy(hwnd) {
      const window = windows.get(hwnd);
      windows.delete(hwnd);
      window?.unhook?.();
      plain.destroy(hwnd);
      window?.procedure.release();
    },
    read(hwnd) {
      const reposted = windows.get(hwnd)?.procedure.reposted.CALLBACK;
      const ids = reposted === undefined ? [CALLBACK_MESSAGE] : [CALLBACK_MESSAGE, reposted];
      return ids.flatMap(message => readQueue({
        hwnd,
        message
      }));
    },
    listen(hwnd, { onMessage, onShellChange }) {
      const window = windows.get(hwnd);
      if (!window) {
        return;
      }

      const { reposted } = window.procedure;
      window.unhook = addMessageHook(({ hwnd: target, id, wParam, lParam }) => {
        const meaning = target === hwnd
          ? meaningOf({
            id,
            reposted
          })
          : null;
        if (!meaning) {
          return false;
        }

        // An app's handler that throws must not end the message pump.
        try {
          if (meaning.change === null) {
            onMessage({
              wparam: wParam,
              lparam: lParam
            });
          } else {
            onShellChange(meaning.change);
          }
        } catch (error) {
          queueMicrotask(() => {
            throw error;
          });
        }

        return true;
      });
    }
  };
  return owner;
}
