import { createUiaInterfaces, memoryArgumentOf } from "#src/automation/uia/interfaces.js";
import { createUiaSession } from "#src/automation/uia/session.js";
import { createElementReader } from "#src/automation/uia/elements.js";
import { ARRAY_GET_ELEMENT_SLOT, ARRAY_LENGTH_SLOT, AUTOMATION_ELEMENT_FROM_HANDLE_SLOT, AUTOMATION_FOCUSED_ELEMENT_SLOT, ELEMENT_FIND_ALL_BUILD_CACHE_SLOT, IID_ELEMENT, IID_ELEMENT_ARRAY, IID_TEXT_PATTERN, IID_TEXT_RANGE, IID_TEXT_RANGE_ARRAY, IID_VALUE_PATTERN, TEXT_PATTERN_DOCUMENT_RANGE_SLOT, TEXT_PATTERN_VISIBLE_RANGES_SLOT, TEXT_RANGE_GET_TEXT_SLOT, TREE_SCOPE_CHILDREN, VALUE_PATTERN_VALUE_SLOT } from "#src/automation/uia/constants.js";
import { UiaElementUnavailableError } from "./backend.ts";
import type { UiaBackend, UiaChild, UiaHandle } from "./backend.ts";
import { UiaPatternId } from "./ids.ts";
import { DynWinRtValue } from "@microsoft/dynwinrt";
import { DynComUnsafe } from "@microsoft/dynwinrt/com/unsafe";
import { NO_ADDRESS, POINTER_BYTES } from "#src/win32/win32-calls.js";

// IUIAutomation and its neighbours (UIAutomationClient.h) have no WinRT form,
// so the methods are declared at their vtable slots, counted in the order the
// header declares them after IUnknown's three. Every argument crosses as a
// raw pointer or integer and every result comes back through memory this file
// owns, so no BSTR, VARIANT or SAFEARRAY marshalling is trusted: a BSTR is
// read through its length prefix and freed, a VARIANT is read at its value
// offset and cleared, and the two arrays are read through their own
// get_Length and GetElement.

/**
 * The real UI Automation calls, over `CUIAutomation`. The COM objects are made
 * on the first call and every pointer is released by `dispose`; the thread
 * that calls must already be in a COM apartment (a worker that called
 * `DynCom.initialize`).
 *
 * @returns A backend for `runUiaClient`.
 */
export function createUiaNativeBackend() {
  const interfaces = createUiaInterfaces();
  const { automationInterface, elementInterface, arrayInterface } = interfaces;
  const { rangeArrayInterface, textPatternInterface, textRangeInterface, valuePatternInterface } = interfaces;
  const session = createUiaSession(interfaces);
  const { hold, outPointer, outMemory, guard, bstrOf, getAutomation, getCacheRequest, register, entryOf, release } =
    session;
  const { propertiesOf, patternOf } = createElementReader({
    interfaces,
    session
  });

  const backend: UiaBackend = {
    elementFromHandle(hwnd) {
      const root = getAutomation();
      const address = guard(() => outPointer(out => {
        automationInterface.method(AUTOMATION_ELEMENT_FROM_HANDLE_SLOT).invoke(root.value, [
          DynComUnsafe.pointer(hwnd),
          out
        ]);
      }));
      return address === NO_ADDRESS ? null : register(
        hold({
          address,
          iid: IID_ELEMENT
        })
      );
    },
    focusedElement() {
      const root = getAutomation();
      const address = guard(() => outPointer(out => {
        automationInterface.method(AUTOMATION_FOCUSED_ELEMENT_SLOT).invoke(root.value, [out]);
      }));
      return address === NO_ADDRESS ? null : register(
        hold({
          address,
          iid: IID_ELEMENT
        })
      );
    },
    properties(handle) {
      return propertiesOf({
        element: entryOf(handle),
        isCached: false
      });
    },
    children(handle) {
      const parent = entryOf(handle);
      const request = getCacheRequest();
      const condition = session.condition();
      const isConditionNull = condition === null;
      if (isConditionNull) {
        return [];
      }

      const arrayAddress = guard(() => outPointer(out => {
        elementInterface.method(ELEMENT_FIND_ALL_BUILD_CACHE_SLOT).invoke(parent.value, [
          DynWinRtValue.i32(TREE_SCOPE_CHILDREN),
          DynComUnsafe.pointer(condition.address),
          DynComUnsafe.pointer(request.address),
          out
        ]);
      }));
      const isArrayAddressNOADDRESS = arrayAddress === NO_ADDRESS;
      if (isArrayAddressNOADDRESS) {
        return [];
      }

      const array = hold({
        address: arrayAddress,
        iid: IID_ELEMENT_ARRAY
      });
      const count = guard(() => outMemory({
        size: POINTER_BYTES,
        read(memory) {
          arrayInterface.method(ARRAY_LENGTH_SLOT).invoke(array.value, [memoryArgumentOf(memory)]);
          return memory.readI32(0);
        }
      }));
      const children: UiaChild[] = [];
      for (let i = 0; i < count; i += 1) {
        const childAddress = guard(() => outPointer(out => {
          arrayInterface.method(ARRAY_GET_ELEMENT_SLOT).invoke(array.value, [DynWinRtValue.i32(i), out]);
        }));
        const child = hold({
          address: childAddress,
          iid: IID_ELEMENT
        });
        try {
          children.push({
            handle: register(child),
            properties: propertiesOf({
              element: child,
              isCached: true
            })
          });
        } catch (error) {
          const isUnavailable = error instanceof UiaElementUnavailableError;
          if (!isUnavailable) {
            throw error;
          }
        }
      }

      return children;
    },
    visibleRanges(handle) {
      const pattern = patternOf({
        element: entryOf(handle),
        pattern: UiaPatternId.text,
        iid: IID_TEXT_PATTERN
      });
      const isPatternNull = pattern === null;
      if (isPatternNull) {
        return null;
      }

      const arrayAddress = guard(() => outPointer(out => {
        textPatternInterface.method(TEXT_PATTERN_VISIBLE_RANGES_SLOT).invoke(pattern.value, [out]);
      }));
      const isArrayAddressNOADDRESS = arrayAddress === NO_ADDRESS;
      if (isArrayAddressNOADDRESS) {
        return [];
      }

      const array = hold({
        address: arrayAddress,
        iid: IID_TEXT_RANGE_ARRAY
      });
      const count = guard(() => outMemory({
        size: POINTER_BYTES,
        read(memory) {
          rangeArrayInterface.method(ARRAY_LENGTH_SLOT).invoke(array.value, [memoryArgumentOf(memory)]);
          return memory.readI32(0);
        }
      }));
      const ranges: UiaHandle[] = [];
      for (let i = 0; i < count; i += 1) {
        const address = guard(() => outPointer(out => {
          rangeArrayInterface.method(ARRAY_GET_ELEMENT_SLOT).invoke(array.value, [DynWinRtValue.i32(i), out]);
        }));
        ranges.push(
          register(
            hold({
              address,
              iid: IID_TEXT_RANGE
            })
          )
        );
      }

      return ranges;
    },
    documentRange(handle) {
      const pattern = patternOf({
        element: entryOf(handle),
        pattern: UiaPatternId.text,
        iid: IID_TEXT_PATTERN
      });
      const isPatternNull = pattern === null;
      if (isPatternNull) {
        return null;
      }

      const address = guard(() => outPointer(out => {
        textPatternInterface.method(TEXT_PATTERN_DOCUMENT_RANGE_SLOT).invoke(pattern.value, [out]);
      }));
      return address === NO_ADDRESS ? null : register(
        hold({
          address,
          iid: IID_TEXT_RANGE
        })
      );
    },
    rangeText({ range, maxLength }) {
      return bstrOf({
        object: entryOf(range),
        interfaceType: textRangeInterface,
        slot: TEXT_RANGE_GET_TEXT_SLOT,
        steps: [DynWinRtValue.i32(maxLength)]
      });
    },
    value(handle) {
      const pattern = patternOf({
        element: entryOf(handle),
        pattern: UiaPatternId.value,
        iid: IID_VALUE_PATTERN
      });
      const isPatternNull = pattern === null;
      if (isPatternNull) {
        return null;
      }

      return bstrOf({
        object: pattern,
        interfaceType: valuePatternInterface,
        slot: VALUE_PATTERN_VALUE_SLOT
      });
    },
    dispose() {
      release();
    }
  };
  return backend;
}
