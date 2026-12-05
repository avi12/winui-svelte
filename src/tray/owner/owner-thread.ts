import type { createThreadBinder } from "#src/tray/thread-bind.js";
import type { MessagePort } from "node:worker_threads";

/** What the owner window's thread is told at start. */
export interface OwnerThreadData {
  readonly moduleUnsafe: string;
  readonly moduleMemory: string;
  readonly procedure: bigint;
  readonly taskbarCreated: number;
  readonly quitMessage: number;
  readonly relayed: readonly number[];

  /** Two slots: how far the thread is (`OwnerThreadProgress`), and the window it made. */
  readonly state: BigInt64Array;
  readonly port: MessagePort;
}

/** How far the thread is. */
export const OwnerThreadProgress = {
  starting: 0n,
  ready: 1n,
  gone: 2n
} as const;

/**
 * The body of the thread that owns a tray window in a process with no message pump: it sleeps in
 * `GetMessageW` and hands the tray's messages to the port. It is stringified, so it uses nothing outside
 * its own body (the numbers mirror `OwnerThreadProgress` and `OwnerThreadData.state`).
 */
export function runOwnerThread({ data, createBinder }: {
  data: OwnerThreadData;
  createBinder: typeof createThreadBinder;
}) {
  const windowProcedureIndex = -4;
  const offsetOfWparam = 16;
  const offsetOfLparam = 24;
  const load = process.getBuiltinModule("node:module").createRequire(data.moduleUnsafe);
  const { DynWin32: win32, DynWin32Unsafe: unsafe } = load(data.moduleUnsafe);
  const { DynComRawMemory: rawMemory } = load(data.moduleMemory);
  const bind = createBinder(unsafe);
  const createWindow = bind({
    entryPoint: "CreateWindowExW",
    parameters: ["u32", "pointer", "pointer", "u32", "i32", "i32", "i32", "i32", "pointer", "pointer", "pointer", "pointer"],
    returnType: "pointer"
  });
  const setProcedure = bind({
    entryPoint: "SetWindowLongPtrW",
    parameters: ["pointer", "i32", "pointer"],
    returnType: "pointer"
  });
  const allowMessage = bind({
    entryPoint: "ChangeWindowMessageFilterEx",
    parameters: ["pointer", "u32", "u32", "pointer"],
    returnType: "i32"
  });
  const getMessage = bind({
    entryPoint: "GetMessageW",
    parameters: ["pointer", "pointer", "u32", "u32"],
    returnType: "i32"
  });
  const dispatchMessage = bind({
    entryPoint: "DispatchMessageW",
    parameters: ["pointer"],
    returnType: "pointer"
  });
  const destroyWindow = bind({
    entryPoint: "DestroyWindow",
    parameters: ["pointer"],
    returnType: "i32"
  });
  const none = unsafe.pointer(null);
  const zero = win32.i32(0);
  const unfiltered = win32.u32(0);
  const className = win32.wideString("STATIC");
  const popup = win32.u32(0x80000000);
  const window = createWindow.invoke([
    unfiltered, className, className, popup, zero, zero, zero, zero, none, none, none, none
  ]).returnValue;
  const hwnd = unsafe.pointerAddress(window);
  setProcedure.invoke([window, win32.i32(windowProcedureIndex), unsafe.pointer(data.procedure)]);
  allowMessage.invoke([window, win32.u32(data.taskbarCreated), win32.u32(1), none]);
  function announce(progress: bigint) {
    Atomics.store(data.state, 0, progress);
    Atomics.notify(data.state, 0);
  }

  const memory = rawMemory.allocate(48, 8);
  const message = unsafe.pointer(memory.pointer().address);
  Atomics.store(data.state, 1, hwnd);
  announce(1n);
  while (win32.toNumber(getMessage.invoke([message, none, unfiltered, unfiltered]).returnValue) > 0) {
    const isOwn = memory.readU64(0) === hwnd;
    const id = memory.readU32(8);
    const isQuit = isOwn && id === data.quitMessage;
    if (isQuit) {
      break;
    }

    const isRelayed = isOwn && data.relayed.includes(id);
    if (isRelayed) {
      data.port.postMessage({
        id,
        wparam: memory.readU64(offsetOfWparam),
        lparam: memory.readU64(offsetOfLparam)
      });
    } else {
      dispatchMessage.invoke([message]);
    }
  }

  destroyWindow.invoke([window]);
  memory.release();
  announce(2n);
}
