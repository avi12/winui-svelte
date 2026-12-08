import { ARRAY_GET_ELEMENT_SLOT, ARRAY_LENGTH_SLOT, AUTOMATION_CONTROL_VIEW_CONDITION_SLOT, AUTOMATION_CREATE_CACHE_REQUEST_SLOT, AUTOMATION_ELEMENT_FROM_HANDLE_SLOT, AUTOMATION_FOCUSED_ELEMENT_SLOT, CACHE_REQUEST_ADD_PROPERTY_SLOT, CACHE_REQUEST_PUT_TREE_FILTER_SLOT, CACHED_OFFSET, ELEMENT_FIND_ALL_BUILD_CACHE_SLOT, ELEMENT_GET_CACHED_PROPERTY_VALUE_SLOT, ELEMENT_GET_CURRENT_PATTERN_AS_SLOT, ELEMENT_GET_CURRENT_PROPERTY_VALUE_SLOT, GETTER_SLOTS, IID_AUTOMATION, IID_CACHE_REQUEST, IID_ELEMENT, IID_ELEMENT_ARRAY, IID_TEXT_PATTERN, IID_TEXT_RANGE, IID_TEXT_RANGE_ARRAY, IID_VALUE_PATTERN, TEXT_PATTERN_DOCUMENT_RANGE_SLOT, TEXT_PATTERN_VISIBLE_RANGES_SLOT, TEXT_RANGE_GET_TEXT_SLOT, UIA_E_ELEMENTNOTAVAILABLE, UIA_E_ELEMENTNOTENABLED, VALUE_PATTERN_VALUE_SLOT } from "#src/automation/uia/constants.js";
import type { DynWinRtValue, WinGuid } from "@microsoft/dynwinrt";
import { DynCom, DynComMethodSig, DynComUnsafe } from "@microsoft/dynwinrt/com/unsafe";
import type { DynComRawMemory } from "@microsoft/dynwinrt/com/unsafe/raw";

// IUIAutomation and its neighbours (UIAutomationClient.h) have no WinRT form,
// so the methods are declared at their vtable slots, counted in the order the
// header declares them after IUnknown's three. Every argument crosses as a
// raw pointer or integer and every result comes back through memory this file
// owns, so no BSTR, VARIANT or SAFEARRAY marshalling is trusted: a BSTR is
// read through its length prefix and freed, a VARIANT is read at its value
// offset and cleared, and the two arrays are read through their own
// get_Length and GetElement.

/** One parameter of a COM method's signature. */
const DynComMethodSigStep = {
  INT: "int",
  POINTER: "pointer"
} as const;

/** One parameter of a COM method's signature. */
export type DynComMethodSigStep = (typeof DynComMethodSigStep)[keyof typeof DynComMethodSigStep];

/** A COM object held, with its raw address. */
export interface Held {
  readonly value: DynWinRtValue;
  readonly address: bigint;
}

/** The signature of a method with these parameters. */
function signatureOf(steps: readonly DynComMethodSigStep[]) {
  let signature = new DynComMethodSig();
  for (const step of steps) {
    signature = signature.addIn(step === DynComMethodSigStep.INT ? DynCom.i32Type() : DynComUnsafe.unclassifiedPointerType());
  }

  return signature;
}

/** A COM interface with methods at the given vtable slots. */
export function interfaceOf({ name, iid, slots }: {
  readonly name: string;
  readonly iid: WinGuid;
  readonly slots: Readonly<Record<number, readonly DynComMethodSigStep[]>>;
}) {
  let registered = DynComUnsafe.registerIUnknownInterface(name, iid);
  for (const [slot, steps] of Object.entries(slots)) {
    registered = registered.addMethodAt(Number(slot), `${name}${slot}`, signatureOf(steps));
  }

  return registered;
}

/** Whether an error says the element is gone. */
export function isUnavailableMessage(message: string) {
  const lower = message.toLowerCase();
  return lower.includes(UIA_E_ELEMENTNOTAVAILABLE) || lower.includes(UIA_E_ELEMENTNOTENABLED);
}

/** The memory's address as an argument. */
export function memoryArgumentOf(memory: DynComRawMemory) {
  return DynComUnsafe.pointer(memory.pointer().address);
}

/** The message of a thrown value. */
export function describe(error: unknown) {
  return error instanceof Error ? error.message : String(error);
}

/** The COM interfaces UI Automation is called through, with the vtable slots used. */
export function createUiaInterfaces() {
  const automationInterface = interfaceOf({
    name: "IUIAutomation",
    iid: IID_AUTOMATION,
    slots: {
      [AUTOMATION_ELEMENT_FROM_HANDLE_SLOT]: [DynComMethodSigStep.POINTER, DynComMethodSigStep.POINTER],
      [AUTOMATION_FOCUSED_ELEMENT_SLOT]: [DynComMethodSigStep.POINTER],
      [AUTOMATION_CONTROL_VIEW_CONDITION_SLOT]: [DynComMethodSigStep.POINTER],
      [AUTOMATION_CREATE_CACHE_REQUEST_SLOT]: [DynComMethodSigStep.POINTER]
    }
  });
  const elementSlots: Record<number, readonly DynComMethodSigStep[]> = {
    [ELEMENT_FIND_ALL_BUILD_CACHE_SLOT]: [DynComMethodSigStep.INT, DynComMethodSigStep.POINTER, DynComMethodSigStep.POINTER, DynComMethodSigStep.POINTER],
    [ELEMENT_GET_CURRENT_PATTERN_AS_SLOT]: [DynComMethodSigStep.INT, DynComMethodSigStep.POINTER, DynComMethodSigStep.POINTER],
    [ELEMENT_GET_CACHED_PROPERTY_VALUE_SLOT]: [DynComMethodSigStep.INT, DynComMethodSigStep.POINTER],
    [ELEMENT_GET_CURRENT_PROPERTY_VALUE_SLOT]: [DynComMethodSigStep.INT, DynComMethodSigStep.POINTER]
  };
  for (const base of GETTER_SLOTS) {
    elementSlots[base] = [DynComMethodSigStep.POINTER];
    elementSlots[base + CACHED_OFFSET] = [DynComMethodSigStep.POINTER];
  }

  const elementInterface = interfaceOf({
    name: "IUIAutomationElement",
    iid: IID_ELEMENT,
    slots: elementSlots
  });
  const cacheRequestInterface = interfaceOf({
    name: "IUIAutomationCacheRequest",
    iid: IID_CACHE_REQUEST,
    slots: {
      [CACHE_REQUEST_ADD_PROPERTY_SLOT]: [DynComMethodSigStep.INT],
      [CACHE_REQUEST_PUT_TREE_FILTER_SLOT]: [DynComMethodSigStep.POINTER]
    }
  });
  const arrayInterface = interfaceOf({
    name: "IUIAutomationElementArray",
    iid: IID_ELEMENT_ARRAY,
    slots: {
      [ARRAY_LENGTH_SLOT]: [DynComMethodSigStep.POINTER],
      [ARRAY_GET_ELEMENT_SLOT]: [DynComMethodSigStep.INT, DynComMethodSigStep.POINTER]
    }
  });
  const rangeArrayInterface = interfaceOf({
    name: "IUIAutomationTextRangeArray",
    iid: IID_TEXT_RANGE_ARRAY,
    slots: {
      [ARRAY_LENGTH_SLOT]: [DynComMethodSigStep.POINTER],
      [ARRAY_GET_ELEMENT_SLOT]: [DynComMethodSigStep.INT, DynComMethodSigStep.POINTER]
    }
  });
  const textPatternInterface = interfaceOf({
    name: "IUIAutomationTextPattern",
    iid: IID_TEXT_PATTERN,
    slots: {
      [TEXT_PATTERN_VISIBLE_RANGES_SLOT]: [DynComMethodSigStep.POINTER],
      [TEXT_PATTERN_DOCUMENT_RANGE_SLOT]: [DynComMethodSigStep.POINTER]
    }
  });
  const textRangeInterface = interfaceOf({
    name: "IUIAutomationTextRange",
    iid: IID_TEXT_RANGE,
    slots: {
      [TEXT_RANGE_GET_TEXT_SLOT]: [DynComMethodSigStep.INT, DynComMethodSigStep.POINTER]
    }
  });
  const valuePatternInterface = interfaceOf({
    name: "IUIAutomationValuePattern",
    iid: IID_VALUE_PATTERN,
    slots: {
      [VALUE_PATTERN_VALUE_SLOT]: [DynComMethodSigStep.POINTER]
    }
  });
  return {
    automationInterface,
    elementInterface,
    cacheRequestInterface,
    arrayInterface,
    rangeArrayInterface,
    textPatternInterface,
    textRangeInterface,
    valuePatternInterface
  };
}
