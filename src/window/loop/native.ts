import type { HostExitRequest } from "#src/window/host/host-exit.js";
import type { LibuvWake } from "#src/window/loop/libuv-wake.js";
import { runMessageHooks } from "#src/window/host/message-hooks.js";
import type { MessageQueue, MessageSource } from "#src/window/loop/message-pump.js";
import { dispatchNextMessage } from "#src/window/loop/message-pump.js";
import { isBun } from "#src/runtime/runtime-engine.js";
import { DynComRawMemory } from "@microsoft/dynwinrt/com/unsafe/raw";
import { DynWin32, DynWin32Unsafe } from "@microsoft/dynwinrt/win32/unsafe";
import { bind, I32, I64, numberOf, POINTER, POINTER_BYTES, pointerOf, U32, withMemory } from "#src/win32/win32-calls.js";
import { stat } from "node:fs";
import { isSignalled, reportedHandleAddress, WAIT_OBJECT_0 } from "#src/window/events/native.js";
import { hasSelfContainedRuntime } from "#src/runtime-files.js";
import path from "node:path";

const MESSAGE_BYTES = 48;

const MESSAGE_ALIGNMENT = 8;

const MESSAGE_HWND_OFFSET = 0;

const MESSAGE_ID_OFFSET = 8;

const MESSAGE_WPARAM_OFFSET = 16;

const MESSAGE_LPARAM_OFFSET = 24;

const WM_QUIT = 0x12;

const PM_REMOVE = 1;

const QS_ALLINPUT = 0x4ff;

const MWMO_INPUTAVAILABLE = 4;

const HANDLE_BYTES = 8;

const WAIT_FAILED = 0xffffffff;

const TIMER_PERIOD_MILLISECONDS = 1;

const WINDOWING_LIBRARY = "Microsoft.UI.Windowing.Core.dll";

// A bare name is looked up only in System32 and the package graph, but also
// finds a library already loaded: a self-contained app's is beside its
// executable, so it is loaded from there first.
function loadSelfContained(library: string) {
  if (!hasSelfContainedRuntime()) {
    return;
  }

  const loadLibrary = bind({
    dll: "kernel32.dll",
    entryPoint: "LoadLibraryW",
    parameters: [POINTER],
    returnType: POINTER
  });
  loadLibrary.invoke([DynWin32.wideString(path.join(path.dirname(process.execPath), library))]);
}

// ContentPreTranslateMessage is exported by the Windows App SDK's
// Microsoft.UI.Windowing.Core.dll, which the bootstrapper put in the process's
// package graph, where the bare name binds it; a self-contained app has it
// beside its executable instead.
/** This thread's Win32 message queue, for the message pump; call it on the thread whose queue it is. */
export function createMessageSource({ wake, hostExit }: {
  wake?: LibuvWake | undefined;
  hostExit?: HostExitRequest | undefined;
} = {}) {
  const peekMessage = bind({
    dll: "user32.dll",
    entryPoint: "PeekMessageW",
    parameters: [POINTER, POINTER, U32, U32, U32],
    returnType: I32
  });
  const translateMessage = bind({
    dll: "user32.dll",
    entryPoint: "TranslateMessage",
    parameters: [POINTER],
    returnType: I32
  });
  const dispatchMessage = bind({
    dll: "user32.dll",
    entryPoint: "DispatchMessageW",
    parameters: [POINTER],
    returnType: I64
  });
  const waitForMessage = bind({
    dll: "user32.dll",
    entryPoint: "MsgWaitForMultipleObjectsEx",
    parameters: [U32, POINTER, U32, U32, U32],
    returnType: U32
  });
  loadSelfContained(WINDOWING_LIBRARY);
  const preTranslateMessage = bind({
    dll: WINDOWING_LIBRARY,
    entryPoint: "ContentPreTranslateMessage",
    parameters: [POINTER],
    returnType: I32
  });
  const message = DynComRawMemory.allocate(MESSAGE_BYTES, MESSAGE_ALIGNMENT);
  const messagePointer = pointerOf(message);
  const noPointer = pointerOf(null);
  const none = DynWin32.u32(0);
  const removeFromQueue = DynWin32.u32(PM_REMOVE);
  const anyInput = DynWin32.u32(QS_ALLINPUT);
  const inputAvailable = DynWin32.u32(MWMO_INPUTAVAILABLE);
  const events = [wake?.handle, hostExit?.event].filter(handle => handle !== undefined);
  const wakeHandles = DynComRawMemory.allocate(HANDLE_BYTES * 2, HANDLE_BYTES);
  for (const [iEvent, event] of events.entries()) {
    wakeHandles.writeU64(iEvent * HANDLE_BYTES, event);
  }

  const hasEvents = events.length > 0;
  const handleCount = DynWin32.u32(events.length);
  const hostExitResult = (wake === undefined ? 0 : 1) + WAIT_OBJECT_0;
  const queue = {
    take() {
      const found = peekMessage.invoke([messagePointer, noPointer, none, none, removeFromQueue]).returnValue;
      return numberOf(found) !== 0;
    },
    isQuit() {
      return message.readI32(MESSAGE_ID_OFFSET) === WM_QUIT;
    },
    isHandledByHook() {
      return runMessageHooks({
        hwnd: message.readU64(MESSAGE_HWND_OFFSET),
        id: message.readU32(MESSAGE_ID_OFFSET),
        wParam: message.readU64(MESSAGE_WPARAM_OFFSET),
        lParam: message.readU64(MESSAGE_LPARAM_OFFSET)
      });
    },
    isConsumedByContent() {
      return numberOf(preTranslateMessage.invoke([messagePointer]).returnValue) !== 0;
    },
    deliver() {
      translateMessage.invoke([messagePointer]);
      dispatchMessage.invoke([messagePointer]);
    }
  } satisfies MessageQueue;
  return {
    dispatchNext() {
      return dispatchNextMessage(queue);
    },
    wait(milliseconds: number) {
      wake?.arm();
      // Read through the closure on every call: the memory is freed when its wrapper is collected.
      const handlesPointer = hasEvents ? pointerOf(wakeHandles) : noPointer;
      const timeout = DynWin32.u32(milliseconds);
      const result = waitForMessage.invoke([handleCount, handlesPointer, timeout, anyInput, inputAvailable]);
      const waited = numberOf(result.returnValue);
      const hasFailed = waited === WAIT_FAILED;
      if (hasFailed) {
        waitForMessage.invoke([none, noPointer, timeout, anyInput, inputAvailable]);
      }

      wake?.disarm();
      const isExitRequested = hostExit !== undefined && waited === hostExitResult;
      if (isExitRequested) {
        hostExit.onRequest();
      }
    },
    idleMilliseconds: wake?.idleMilliseconds
  } satisfies MessageSource;
}

/**
 * Asks Windows for 1 ms timer ticks and returns what gives them back. Without
 * it every wait the pump does and every timer rounds up to a tick of about
 * 15.6 ms; browsers ask for the same while a page is visible.
 */
export function requestFineTimerResolution() {
  const begin = bind({
    dll: "winmm.dll",
    entryPoint: "timeBeginPeriod",
    parameters: [U32],
    returnType: U32
  });
  const end = bind({
    dll: "winmm.dll",
    entryPoint: "timeEndPeriod",
    parameters: [U32],
    returnType: U32
  });
  begin.invoke([DynWin32.u32(TIMER_PERIOD_MILLISECONDS)]);
  return () => {
    end.invoke([DynWin32.u32(TIMER_PERIOD_MILLISECONDS)]);
  };
}

const LOOP_OFFSET = 8;

const IOCP_OFFSET = 56;

const POINTER_ALIGNMENT = 8;

const OBJECT_TYPE_BUFFER_BYTES = 256;

const OBJECT_TYPE_NAME_LENGTH_OFFSET = 0;

const OBJECT_TYPE_NAME_POINTER_OFFSET = 8;

const OBJECT_TYPE_INFORMATION = 2;

const IO_COMPLETION_TYPE = "IoCompletion";

// Handle values are multiples of four, and the thread's loop is made early, so its port has a low one.
const HANDLE_STEP = 4;

const HANDLE_LIMIT = 0x4000;

const PORT_SEARCH_MILLISECONDS = 100;

function readPointer({ address, scratch, copyMemory }: {
  address: bigint;
  scratch: DynComRawMemory;
  copyMemory: ReturnType<typeof bind>;
}) {
  copyMemory.invoke([pointerOf(scratch), DynWin32Unsafe.pointer(address), DynWin32.u64(BigInt(POINTER_BYTES))]);
  return scratch.readU64(0);
}

function objectTypeOf({ handle, queryObject }: {
  handle: bigint;
  queryObject: ReturnType<typeof bind>;
}) {
  return withMemory({
    size: OBJECT_TYPE_BUFFER_BYTES,
    alignment: POINTER_ALIGNMENT,
    use(buffer) {
      const status = numberOf(
        queryObject.invoke([
          DynWin32Unsafe.pointer(handle),
          DynWin32.u32(OBJECT_TYPE_INFORMATION),
          pointerOf(buffer),
          DynWin32.u32(OBJECT_TYPE_BUFFER_BYTES),
          pointerOf(null)
        ]).returnValue
      );
      const isFailed = status < 0;
      if (isFailed) {
        return "";
      }

      // The name's characters follow the structure inside the same buffer.
      const bytes = buffer.readU16(OBJECT_TYPE_NAME_LENGTH_OFFSET);
      const textOffset = buffer.readU64(OBJECT_TYPE_NAME_POINTER_OFFSET) - buffer.pointer().address;
      return buffer.readBytes(textOffset, bytes).toString("utf16le");
    }
  });
}

function bindQueryObject() {
  return bind({
    dll: "ntdll.dll",
    entryPoint: "NtQueryObject",
    parameters: [POINTER, U32, POINTER, U32, POINTER],
    returnType: I32
  });
}

// Bun lists no libuv handles and exports no way to its thread's loop, so the
// port is the one of the process's ports that a file system request signals.
function findSignalledCompletionPort() {
  const queryObject = bindQueryObject();
  const candidates = Array.from({ length: HANDLE_LIMIT / HANDLE_STEP }, (_, i) => BigInt((i + 1) * HANDLE_STEP));
  const ports = candidates.filter(handle => objectTypeOf({
    handle,
    queryObject
  }) === IO_COMPLETION_TYPE);
  const signalledBefore = ports.filter(isSignalled);
  stat(process.execPath, () => undefined);
  const deadline = performance.now() + PORT_SEARCH_MILLISECONDS;
  while (performance.now() < deadline) {
    const answered = ports.find(port => !signalledBefore.includes(port) && isSignalled(port));
    const isFound = answered !== undefined;
    if (isFound) {
      return answered;
    }
  }

  // A packet queued before the request leaves the port signalled all along.
  const isUnambiguous = signalledBefore.length === 1;
  return isUnambiguous ? signalledBefore[0] : undefined;
}

/**
 * The I/O completion port of this thread's libuv loop. Under Node.js it is found through the
 * address of one of its handles that Node's diagnostic report lists (a handle's
 * second pointer is its loop, and the port the first private field after the
 * loop's public ones, libuv 1.x on Windows); undefined when what is found is
 * not such a port. Costs a diagnostic report, about 40 ms. Under Bun it is the
 * port a file system request signals; undefined when none answers.
 */
export function findLoopCompletionPort() {
  if (isBun()) {
    return findSignalledCompletionPort();
  }

  Object.assign(process.report, {
    excludeNetwork: true,
    excludeEnv: true
  });
  const report: unknown = process.report.getReport();
  const reported = reportedHandleAddress(report);
  const isMissing = reported === undefined;
  if (isMissing) {
    return undefined;
  }

  const copyMemory = bind({
    dll: "kernel32.dll",
    entryPoint: "RtlMoveMemory",
    parameters: [POINTER, POINTER, "u64"],
    returnType: I32
  });
  const queryObject = bindQueryObject();
  const scratch = DynComRawMemory.allocate(POINTER_BYTES, POINTER_ALIGNMENT);
  try {
    const loop = readPointer({
      address: BigInt(reported) + BigInt(LOOP_OFFSET),
      scratch,
      copyMemory
    });
    const iocp = readPointer({
      address: loop + BigInt(IOCP_OFFSET),
      scratch,
      copyMemory
    });
    const isPort = objectTypeOf({
      handle: iocp,
      queryObject
    }) === IO_COMPLETION_TYPE;
    return isPort ? iocp : undefined;
  } finally {
    scratch.release();
  }
}
