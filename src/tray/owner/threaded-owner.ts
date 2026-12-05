import { OwnerThreadProgress, runOwnerThread } from "./owner-thread.ts";
import type { OwnerThreadData } from "./owner-thread.ts";
import { createRelayProcedure, meaningOf, registeredMessage } from "./relay-procedure.ts";
import { CALLBACK_MESSAGE, createPolledOwner } from "./tray-owner.ts";
import type { CallbackParameters, TrayOwner } from "./tray-owner.ts";
import { canRunMachineCode } from "#src/native-code/executable.js";
import { createThreadBinder } from "#src/tray/thread-bind.js";
import { bindDll } from "#src/win32-calls.js";
import { createRequire } from "node:module";
import { MessageChannel, receiveMessageOnPort, Worker } from "node:worker_threads";
import type { MessagePort } from "node:worker_threads";

const QUIT_NAME = "winui-svelte.tray.quit";
const THREAD_TIMEOUT_MILLISECONDS = 10_000;
const SHARED_SLOTS = 2;
const SLOT_PROGRESS = 0;
const SLOT_WINDOW = 1;
// Reached without `require`, so the source runs whether the process evaluates it as a script or a module.
const THREAD_SOURCE = `(${runOwnerThread.toString()})({
  data: process.getBuiltinModule("node:worker_threads").workerData,
  createBinder: ${createThreadBinder.toString()}
})`;

interface Posted extends CallbackParameters {
  readonly id: number;
}

interface ThreadedWindow {
  readonly procedure: ReturnType<typeof createRelayProcedure>;
  readonly state: BigInt64Array;
  readonly port: MessagePort;
}

function isPast({ state, progress }: {
  readonly state: BigInt64Array;
  readonly progress: bigint;
}) {
  Atomics.wait(state, SLOT_PROGRESS, progress, THREAD_TIMEOUT_MILLISECONDS);
  return Atomics.load(state, SLOT_PROGRESS) !== progress;
}

function startThread(quitMessage: number) {
  const procedure = createRelayProcedure();
  const { port1: port, port2: threadPort } = new MessageChannel();
  const state = new BigInt64Array(new SharedArrayBuffer(SHARED_SLOTS * BigInt64Array.BYTES_PER_ELEMENT));
  const require = createRequire(import.meta.url);
  const data: OwnerThreadData = {
    moduleUnsafe: require.resolve("@microsoft/dynwinrt/win32/unsafe"),
    moduleMemory: require.resolve("@microsoft/dynwinrt/com/unsafe/raw"),
    procedure: procedure.address,
    taskbarCreated: procedure.taskbarCreated,
    quitMessage,
    relayed: [CALLBACK_MESSAGE, ...Object.values(procedure.reposted)],
    state,
    port: threadPort
  };
  new Worker(THREAD_SOURCE, {
    eval: true,
    workerData: data,
    transferList: [threadPort]
  });
  const isReady = isPast({
    state,
    progress: OwnerThreadProgress.starting
  });
  if (!isReady) {
    throw new Error("the tray's window thread did not start");
  }

  return {
    procedure,
    state,
    port
  };
}

/**
 * An owner window on a thread of its own, for a process with no message pump: the thread sleeps until a
 * message arrives. Polled on a processor other than x64.
 */
export function createThreadedOwner() {
  if (!canRunMachineCode()) {
    return createPolledOwner();
  }

  const user32 = bindDll({
    dll: "user32.dll",
    functions: {
      post: ["PostMessageW", ["pointer", "u32", "i64", "i64"], "i32"]
    }
  });
  const quitMessage = registeredMessage(QUIT_NAME);
  const windows = new Map<bigint, ThreadedWindow>();
  const owner: TrayOwner = {
    create() {
      const window = startThread(quitMessage);
      const hwnd = Atomics.load(window.state, SLOT_WINDOW);
      windows.set(hwnd, window);
      return hwnd;
    },
    destroy(hwnd) {
      const window = windows.get(hwnd);
      if (!window) {
        return;
      }

      windows.delete(hwnd);
      window.port.close();
      user32.post(hwnd, quitMessage, 0n, 0n);
      // The procedure is freed only once its window is gone; a stuck thread keeps it.
      const isGone = isPast({
        state: window.state,
        progress: OwnerThreadProgress.ready
      });
      if (isGone) {
        window.procedure.release();
      }
    },
    read(hwnd) {
      const window = windows.get(hwnd);
      const taken: CallbackParameters[] = [];
      if (!window) {
        return taken;
      }

      const { port, procedure: { reposted } } = window;
      for (let received = receiveMessageOnPort(port); received; received = receiveMessageOnPort(port)) {
        // The thread posts nothing but `Posted`.
        const posted: Posted = received.message;
        const meaning = meaningOf({
          id: posted.id,
          reposted
        });
        const isCallback = meaning?.change === null;
        if (isCallback) {
          taken.push(posted);
        }
      }

      return taken;
    },
    listen(hwnd, { onMessage, onShellChange }) {
      const window = windows.get(hwnd);
      window?.port.on("message", (posted: Posted) => {
        const meaning = meaningOf({
          id: posted.id,
          reposted: window.procedure.reposted
        });
        if (!meaning) {
          return;
        }

        if (meaning.change === null) {
          onMessage(posted);
          return;
        }

        onShellChange(meaning.change);
      });
    }
  };
  return owner;
}
