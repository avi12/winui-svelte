import type { createUiaInterfaces, Held } from "#src/automation/uia/interfaces.js";
import type { createUiaSession } from "#src/automation/uia/session.js";
import { memoryArgumentOf } from "#src/automation/uia/interfaces.js";
import { CACHED_OFFSET, ELEMENT_AUTOMATION_ID_SLOT, ELEMENT_BOUNDING_RECTANGLE_SLOT, ELEMENT_CLASS_NAME_SLOT, ELEMENT_CONTROL_TYPE_SLOT, ELEMENT_GET_CACHED_PROPERTY_VALUE_SLOT, ELEMENT_GET_CURRENT_PATTERN_AS_SLOT, ELEMENT_GET_CURRENT_PROPERTY_VALUE_SLOT, ELEMENT_IS_OFFSCREEN_SLOT, ELEMENT_NAME_SLOT, ELEMENT_PROCESS_ID_SLOT, RECT_BOTTOM_OFFSET, RECT_BYTES, RECT_RIGHT_OFFSET, RECT_TOP_OFFSET, VARIANT_BYTES, VARIANT_VALUE_OFFSET, VT_BOOL, VT_EMPTY, VT_I4 } from "#src/automation/uia/constants.js";
import type { UiaProperties } from "#src/automation/backend.js";
import { HEADING_LEVEL_FIRST, HEADING_LEVEL_NONE, UiaPropertyId } from "#src/automation/ids.js";
import type { UiaControlType } from "#src/automation/ids.js";
import type { WinGuid } from "@microsoft/dynwinrt";
import { DynWinRtValue } from "@microsoft/dynwinrt";
import { DynComUnsafe } from "@microsoft/dynwinrt/com/unsafe";
import { DynComRawCleanup } from "@microsoft/dynwinrt/com/unsafe/raw";
import { NO_ADDRESS, POINTER_BYTES } from "#src/win32/win32-calls.js";

// IUIAutomation and its neighbours (UIAutomationClient.h) have no WinRT form,
// so the methods are declared at their vtable slots, counted in the order the
// header declares them after IUnknown's three. Every argument crosses as a
// raw pointer or integer and every result comes back through memory this file
// owns, so no BSTR, VARIANT or SAFEARRAY marshalling is trusted: a BSTR is
// read through its length prefix and freed, a VARIANT is read at its value
// offset and cleared, and the two arrays are read through their own
// get_Length and GetElement.

/** Reads an element's properties and patterns. */
export function createElementReader({ interfaces, session }: {
  readonly interfaces: ReturnType<typeof createUiaInterfaces>;
  readonly session: ReturnType<typeof createUiaSession>;
}) {
  const { elementInterface } = interfaces;
  const { hold, outPointer, outMemory, guard, bstrOf } = session;

  function numberOut({ object, slot }: {
    readonly object: Held;
    readonly slot: number;
  }) {
    return guard(() => outMemory({
      size: POINTER_BYTES,
      read(memory) {
        elementInterface.method(slot).invoke(object.value, [memoryArgumentOf(memory)]);
        return memory.readI32(0);
      }
    }));
  }

  function variantOf({ element, property, isCached }: {
    readonly element: Held;
    readonly property: number;
    readonly isCached: boolean;
  }) {
    return guard(() => outMemory({
      size: VARIANT_BYTES,
      read(memory) {
        memory.writeBytes(0, Buffer.alloc(VARIANT_BYTES));
        const slot = isCached ? ELEMENT_GET_CACHED_PROPERTY_VALUE_SLOT : ELEMENT_GET_CURRENT_PROPERTY_VALUE_SLOT;
        elementInterface.method(slot).invoke(element.value, [DynWinRtValue.i32(property), memoryArgumentOf(memory)]);
        const type = memory.readU16(0);
        const raw = memory.readI32(VARIANT_VALUE_OFFSET);
        DynComRawCleanup.variantClear(memory, 0);
        const isNumber = type === VT_I4;
        const isBoolean = type === VT_BOOL;
        const isEmpty = type === VT_EMPTY;
        return {
          number: isNumber ? raw : 0,
          boolean: isBoolean ? memory.readI16(VARIANT_VALUE_OFFSET) !== 0 : false,
          isEmpty
        };
      }
    }));
  }

  function propertiesOf({ element, isCached }: {
    readonly element: Held;
    readonly isCached: boolean;
  }) {
    const offset = isCached ? CACHED_OFFSET : 0;
    const rectangle = guard(() => outMemory({
      size: RECT_BYTES,
      read(memory) {
        elementInterface.method(ELEMENT_BOUNDING_RECTANGLE_SLOT + offset).invoke(element.value, [memoryArgumentOf(memory)]);
        const left = memory.readI32(0);
        const top = memory.readI32(RECT_TOP_OFFSET);
        return {
          left,
          top,
          width: memory.readI32(RECT_RIGHT_OFFSET) - left,
          height: memory.readI32(RECT_BOTTOM_OFFSET) - top
        };
      }
    }));
    const level = variantOf({
      element,
      property: UiaPropertyId.headingLevel,
      isCached
    }).number;
    const isHeading = level > HEADING_LEVEL_NONE;
    const properties: UiaProperties = {
      name: bstrOf({
        object: element,
        interfaceType: elementInterface,
        slot: ELEMENT_NAME_SLOT + offset
      }),
      className: bstrOf({
        object: element,
        interfaceType: elementInterface,
        slot: ELEMENT_CLASS_NAME_SLOT + offset
      }),
      automationId: bstrOf({
        object: element,
        interfaceType: elementInterface,
        slot: ELEMENT_AUTOMATION_ID_SLOT + offset
      }),
      controlType: numberOut({
        object: element,
        slot: ELEMENT_CONTROL_TYPE_SLOT + offset
      }) as UiaControlType,
      processId: numberOut({
        object: element,
        slot: ELEMENT_PROCESS_ID_SLOT + offset
      }),
      isOffscreen: numberOut({
        object: element,
        slot: ELEMENT_IS_OFFSCREEN_SLOT + offset
      }) !== 0,
      boundingRectangle: rectangle,
      headingLevel: isHeading ? level - HEADING_LEVEL_FIRST + 1 : 0,
      hasTextPattern: variantOf({
        element,
        property: UiaPropertyId.isTextPatternAvailable,
        isCached
      }).boolean,
      hasValuePattern: variantOf({
        element,
        property: UiaPropertyId.isValuePatternAvailable,
        isCached
      }).boolean
    };
    return properties;
  }

  function patternOf({ element, pattern, iid }: {
    readonly element: Held;
    readonly pattern: number;
    readonly iid: WinGuid;
  }) {
    const address = guard(() => outPointer(out => {
      elementInterface.method(ELEMENT_GET_CURRENT_PATTERN_AS_SLOT).invoke(element.value, [
        DynWinRtValue.i32(pattern),
        DynComUnsafe.iidPointer(iid),
        out
      ]);
    }));
    return address === NO_ADDRESS ? null : hold({
      address,
      iid
    });
  }

  return {
    propertiesOf,
    patternOf
  };
}
