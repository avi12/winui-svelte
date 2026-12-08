import { DynWinRtValue } from "@microsoft/dynwinrt";
import type { WinGuid } from "@microsoft/dynwinrt";
import { DynComMethodSig, DynComUnsafe } from "@microsoft/dynwinrt/com/unsafe";
import { DynComRawMemory, DynComRawOwnedComPointer } from "@microsoft/dynwinrt/com/unsafe/raw";
import { call } from "#src/renderer/host/values/reflect.js";
import { POINTER_BYTES } from "#src/win32/win32-calls.js";

// The `I...Interop` interfaces a desktop app calls for a system pane of one of
// its windows, because `GetForCurrentView` needs the UWP view an unpackaged
// process has not got. None is in the Windows metadata, so their two methods,
// `GetForWindow` and the one that shows the pane right after it, are declared
// here by hand.

const FROM_NATIVE = "_fromNative";

/** The slot of the first method after the interface it derives from. */
export const InteropBase = {
  UNKNOWN: 3,
  INSPECTABLE: 6
} as const;
/** One of the {@link InteropBase} slots. */
export type InteropBase = typeof InteropBase[keyof typeof InteropBase];

/** One window interop interface, as its header declares it. */
export interface WindowInterop {
  readonly className: string;
  readonly name: string;
  readonly iid: WinGuid;
  readonly base: InteropBase;
  readonly showName: string;

  /** The interface of the operation the show method returns, when it returns one. */
  readonly showResult?: WinGuid;
}

function pointerArguments(count: number) {
  let signature = new DynComMethodSig();
  for (let i = 0; i < count; i++) {
    signature = signature.addIn(DynComUnsafe.unclassifiedPointerType());
  }

  return signature;
}

// GetForWindow(hwnd, riid, out); the show method takes the window, and the same
// two more when it returns something.
const GET_ARGUMENTS = 3;

function invoke({ interop, slot, values }: {
  interop: WindowInterop;
  slot: number;
  values: ReturnType<typeof DynComUnsafe.pointer>[];
}) {
  const factory = DynWinRtValue.activationFactory(interop.className);
  const target = DynComRawOwnedComPointer.queryInterface(factory, interop.iid).intoManaged(interop.iid);
  const showArguments = interop.showResult === undefined ? 1 : GET_ARGUMENTS;
  try {
    DynComUnsafe.registerIUnknownInterface(interop.name, interop.iid)
      .addMethodAt(interop.base, "GetForWindow", pointerArguments(GET_ARGUMENTS))
      .addMethodAt(interop.base + 1, interop.showName, pointerArguments(showArguments))
      .method(slot)
      .invoke(target, values);
  } finally {
    target.release();
  }
}

function resultOf({ interop, slot, hwnd, iid }: {
  interop: WindowInterop;
  slot: number;
  hwnd: bigint;
  iid: WinGuid;
}) {
  const result = DynComRawMemory.allocate(POINTER_BYTES, POINTER_BYTES);
  try {
    invoke({
      interop,
      slot,
      values: [DynComUnsafe.pointer(hwnd), DynComUnsafe.iidPointer(iid), DynComUnsafe.pointer(result.pointer().address)]
    });
    return DynComUnsafe.adoptOwnedComPointer(result.readU64(0), iid);
  } finally {
    result.release();
  }
}

interface Wrapper<T> {
  readonly name: string;
  readonly prototype: T;
}

function isWrappedBy<T>(wrapper: Wrapper<T>) {
  return (value: unknown): value is T => Object.prototype.isPrototypeOf.call(wrapper.prototype, Object(value));
}

/**
 * The manager of a window (`GetForWindow`), wrapped in its generated class.
 *
 * @param options - The interop, the window's handle, and the class and interface of the manager.
 * @returns The manager.
 */
export function managerForWindow<T>({ interop, hwnd, wrapper, iid }: {
  interop: WindowInterop;
  hwnd: bigint;
  // A generated class has a private constructor, so only these two members type it.
  wrapper: Wrapper<T>;
  iid: WinGuid;
}) {
  const manager = resultOf({
    interop,
    slot: interop.base,
    hwnd,
    iid
  });
  // The generated class makes its wrapper from a returned value in a static the types do not show.
  const wrapped = call(wrapper, FROM_NATIVE, manager);
  const isOfWrapper = isWrappedBy(wrapper);
  const isManager = isOfWrapper(wrapped);
  if (!isManager) {
    throw new TypeError(`GetForWindow returned no ${wrapper.name}`);
  }

  return wrapped;
}

/**
 * Shows the system pane of a window.
 *
 * @param options - The interop and the window's handle.
 */
export function showForWindow({ interop, hwnd }: {
  interop: WindowInterop;
  hwnd: bigint;
}) {
  const slot = interop.base + 1;
  const { showResult } = interop;
  if (showResult === undefined) {
    invoke({
      interop,
      slot,
      values: [DynComUnsafe.pointer(hwnd)]
    });
    return;
  }

  resultOf({
    interop,
    slot,
    hwnd,
    iid: showResult
  });
}
