import type { createUiaInterfaces, Held, interfaceOf } from "#src/automation/uia/interfaces.js";
import { describe, isUnavailableMessage, memoryArgumentOf } from "#src/automation/uia/interfaces.js";
import { AUTOMATION_CONTROL_VIEW_CONDITION_SLOT, AUTOMATION_CREATE_CACHE_REQUEST_SLOT, BSTR_LENGTH_BYTES, CACHE_REQUEST_ADD_PROPERTY_SLOT, CACHE_REQUEST_PUT_TREE_FILTER_SLOT, CLSID_UI_AUTOMATION, IID_AUTOMATION, IID_CACHE_REQUEST, IID_CONDITION, MAX_BSTR_BYTES } from "#src/automation/uia/constants.js";
import { UiaElementUnavailableError } from "#src/automation/backend.js";
import type { UiaHandle } from "#src/automation/backend.js";
import { UiaPropertyId } from "#src/automation/ids.js";
import type { WinGuid } from "@microsoft/dynwinrt";
import { DynWinRtValue } from "@microsoft/dynwinrt";
import { DynComUnsafe } from "@microsoft/dynwinrt/com/unsafe";
import { DynComRawCleanup, DynComRawMemory, DynComRawPointer } from "@microsoft/dynwinrt/com/unsafe/raw";
import { NO_ADDRESS, POINTER_BYTES } from "#src/win32/win32-calls.js";

// IUIAutomation and its neighbours (UIAutomationClient.h) have no WinRT form,
// so the methods are declared at their vtable slots, counted in the order the
// header declares them after IUnknown's three. Every argument crosses as a
// raw pointer or integer and every result comes back through memory this file
// owns, so no BSTR, VARIANT or SAFEARRAY marshalling is trusted: a BSTR is
// read through its length prefix and freed, a VARIANT is read at its value
// offset and cleared, and the two arrays are read through their own
// get_Length and GetElement.

/** The COM pointers one backend holds, and the calls that read through them. */
export function createUiaSession(interfaces: ReturnType<typeof createUiaInterfaces>) {
  const { automationInterface, cacheRequestInterface } = interfaces;
  const held: Held[] = [];
  const handles: Held[] = [];
  let automation: Held | null = null;
  let cacheRequest: Held | null = null;
  let conditionHeld: Held | null = null;

  function hold({ address, iid }: {
    readonly address: bigint;
    readonly iid: WinGuid;
  }) {
    const value = DynComUnsafe.adoptOwnedComPointer(address, iid);
    const entry = {
      value,
      address
    };
    held.push(entry);
    return entry;
  }

  function outPointer(call: (out: DynWinRtValue) => void) {
    const memory = DynComRawMemory.allocate(POINTER_BYTES, POINTER_BYTES);
    try {
      call(memoryArgumentOf(memory));
      return memory.readU64(0);
    } finally {
      memory.release();
    }
  }

  function outMemory<T>({ size, read }: {
    readonly size: number;
    readonly read: (memory: DynComRawMemory) => T;
  }) {
    const memory = DynComRawMemory.allocate(size, POINTER_BYTES);
    try {
      return read(memory);
    } finally {
      memory.release();
    }
  }

  function guard<T>(call: () => T) {
    try {
      return call();
    } catch (error) {
      const message = describe(error);
      const isUnavailable = isUnavailableMessage(message);
      if (isUnavailable) {
        throw new UiaElementUnavailableError(message);
      }

      throw error;
    }
  }

  function readBstr(address: bigint) {
    const isAddressNOADDRESS = address === NO_ADDRESS;
    if (isAddressNOADDRESS) {
      return "";
    }

    const prefix = address - BigInt(BSTR_LENGTH_BYTES);
    const length = DynComRawMemory.fromUnsafeAddress(prefix, BSTR_LENGTH_BYTES, 1).readU32(0);
    const isSane = length <= MAX_BSTR_BYTES;
    const isReadable = isSane && length > 0;
    const text = isReadable
      ? DynComRawMemory.fromUnsafeAddress(address, length, 1).readBytes(0, length).toString("utf16le")
      : "";
    DynComRawCleanup.sysFreeString(DynComRawPointer.fromAddress(address));
    return text;
  }

  function bstrOf({ object, interfaceType, slot, steps }: {
    readonly object: Held;
    readonly interfaceType: ReturnType<typeof interfaceOf>;
    readonly slot: number;
    readonly steps?: readonly DynWinRtValue[];
  }) {
    return guard(() => readBstr(
      outPointer(out => {
        interfaceType.method(slot).invoke(object.value, [...steps ?? [], out]);
      })
    ));
  }

  function getAutomation() {
    if (automation) {
      return automation;
    }

    const created = DynComUnsafe.coCreateInstance(CLSID_UI_AUTOMATION, IID_AUTOMATION);
    const address = DynComRawPointer.fromManagedBorrowed(created).address;
    const entry = {
      value: created,
      address
    };
    held.push(entry);
    automation = entry;
    return entry;
  }

  function getCacheRequest() {
    if (cacheRequest) {
      return cacheRequest;
    }

    const root = getAutomation();
    const request = hold({
      address: outPointer(out => {
        automationInterface.method(AUTOMATION_CREATE_CACHE_REQUEST_SLOT).invoke(root.value, [out]);
      }),
      iid: IID_CACHE_REQUEST
    });
    const condition = hold({
      address: outPointer(out => {
        automationInterface.method(AUTOMATION_CONTROL_VIEW_CONDITION_SLOT).invoke(root.value, [out]);
      }),
      iid: IID_CONDITION
    });
    const cached = [
      UiaPropertyId.name, UiaPropertyId.className, UiaPropertyId.automationId, UiaPropertyId.controlType,
      UiaPropertyId.processId, UiaPropertyId.isOffscreen, UiaPropertyId.boundingRectangle,
      UiaPropertyId.headingLevel, UiaPropertyId.isTextPatternAvailable, UiaPropertyId.isValuePatternAvailable
    ];
    for (const property of cached) {
      cacheRequestInterface.method(CACHE_REQUEST_ADD_PROPERTY_SLOT).invoke(request.value, [
        DynWinRtValue.i32(property)
      ]);
    }

    cacheRequestInterface.method(CACHE_REQUEST_PUT_TREE_FILTER_SLOT).invoke(request.value, [
      DynComUnsafe.pointer(condition.address)
    ]);
    cacheRequest = request;
    conditionHeld = condition;
    return request;
  }

  function register(entry: Held) {
    handles.push(entry);
    return handles.length - 1;
  }

  function entryOf(handle: UiaHandle) {
    const entry = handles[handle];
    const isEntryUndefined = entry === undefined;
    if (isEntryUndefined) {
      throw new UiaElementUnavailableError("the handle is not of this scope");
    }

    return entry;
  }

  function release() {
    for (const entry of held.reverse()) {
      entry.value.release();
    }

    held.length = 0;
    handles.length = 0;
    automation = null;
    cacheRequest = null;
    conditionHeld = null;
  }

  return {
    hold,
    outPointer,
    outMemory,
    guard,
    bstrOf,
    getAutomation,
    getCacheRequest,
    register,
    entryOf,
    release,
    condition: () => conditionHeld
  };
}
