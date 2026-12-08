import { DynWin32, DynWin32Unsafe } from "@microsoft/dynwinrt/win32/unsafe";
import { addressOf, bind, numberOf, pointerOf, wideMemory } from "#src/win32/win32-calls.js";

export const WAIT_OBJECT_0 = 0;

// INVALID_HANDLE_VALUE: CreateIoCompletionPort makes a port tied to no file.
const NO_FILE_HANDLE = 0xffffffffffffffffn;

/** Whether a handle is signalled right now. */
export function isSignalled(handle: bigint) {
  return waitForHandle({
    handle,
    milliseconds: 0
  });
}

interface ReportedHandle {
  address: string;
}

function isReportedHandle(value: unknown): value is ReportedHandle {
  return typeof value === "object" && value !== null && "address" in value && typeof value.address === "string";
}

/** The address of a handle that libuv reports. */
export function reportedHandleAddress(report: unknown) {
  const hasLibuv = typeof report === "object" && report !== null && "libuv" in report;
  const libuv: unknown = hasLibuv ? report.libuv : undefined;
  const handles: unknown[] = Array.isArray(libuv) ? libuv : [];
  return handles.find(isReportedHandle)?.address;
}

const EVENT_ALL_ACCESS = 0x1f0003;

/**
 * An event of this process, manual-reset unless `isAutoReset`; named, it is
 * visible to every thread by that name, and unnamed (`name` null) only by the
 * handle. Lives as long as the process.
 */
export function createNamedEvent({ name, isSet, isAutoReset }: {
  name: string | null;
  isSet: boolean;
  isAutoReset: boolean;
}) {
  const create = bind({
    dll: "kernel32.dll",
    entryPoint: "CreateEventW",
    parameters: ["pointer", "i32", "i32", "pointer"],
    returnType: "pointer"
  });
  const text = name === null ? null : wideMemory(name);
  try {
    const created = create.invoke([
      pointerOf(null),
      DynWin32.i32(isAutoReset ? 0 : 1),
      DynWin32.i32(isSet ? 1 : 0),
      pointerOf(text)
    ]).returnValue;
    return addressOf(created);
  } finally {
    text?.release();
  }
}

/**
 * Whether a wait can listen to an I/O completion port: signalled while a packet is queued, not while the port is
 * empty. Windows' own CoreMessaging relies on it and Microsoft documents it nowhere, so it is tried on a port of
 * its own before libuv's is waited on.
 */
export function isCompletionPortWaitable() {
  const create = bind({
    dll: "kernel32.dll",
    entryPoint: "CreateIoCompletionPort",
    parameters: ["pointer", "pointer", "u64", "u32"],
    returnType: "pointer"
  });
  const post = bind({
    dll: "kernel32.dll",
    entryPoint: "PostQueuedCompletionStatus",
    parameters: ["pointer", "u32", "u64", "pointer"],
    returnType: "i32"
  });
  const close = bind({
    dll: "kernel32.dll",
    entryPoint: "CloseHandle",
    parameters: ["pointer"],
    returnType: "i32"
  });
  const created = create.invoke([
    DynWin32Unsafe.pointer(NO_FILE_HANDLE),
    pointerOf(null),
    DynWin32.u64(0n),
    DynWin32.u32(1)
  ]).returnValue;
  const port = addressOf(created);
  if (!port) {
    return false;
  }

  function isSignalled() {
    return waitForHandle({
      handle: port,
      milliseconds: 0
    });
  }

  try {
    const wasSignalledEmpty = isSignalled();
    post.invoke([DynWin32Unsafe.pointer(port), DynWin32.u32(0), DynWin32.u64(0n), pointerOf(null)]);
    return !wasSignalledEmpty && isSignalled();
  } finally {
    close.invoke([DynWin32Unsafe.pointer(port)]);
  }
}

/** The named event `name` if some thread of this process made it; 0n when none did. */
export function openNamedEvent(name: string) {
  const open = bind({
    dll: "kernel32.dll",
    entryPoint: "OpenEventW",
    parameters: ["u32", "i32", "pointer"],
    returnType: "pointer"
  });
  const text = wideMemory(name);
  try {
    return addressOf(open.invoke([DynWin32.u32(EVENT_ALL_ACCESS), DynWin32.i32(0), pointerOf(text)]).returnValue);
  } finally {
    text.release();
  }
}

/** Signals (`isSet`) or clears the event. */
export function changeEvent({ event, isSet }: {
  event: bigint;
  isSet: boolean;
}) {
  const change = bind({
    dll: "kernel32.dll",
    entryPoint: isSet ? "SetEvent" : "ResetEvent",
    parameters: ["pointer"],
    returnType: "i32"
  });
  change.invoke([DynWin32Unsafe.pointer(event)]);
}

/** Waits for a waitable handle, an event for one; true when it is signalled. */
export function waitForHandle({ handle, milliseconds }: {
  handle: bigint;
  milliseconds: number;
}) {
  const wait = bind({
    dll: "kernel32.dll",
    entryPoint: "WaitForSingleObject",
    parameters: ["pointer", "u32"],
    returnType: "u32"
  });
  const result = wait.invoke([DynWin32Unsafe.pointer(handle), DynWin32.u32(milliseconds)]).returnValue;
  return numberOf(result) === WAIT_OBJECT_0;
}
