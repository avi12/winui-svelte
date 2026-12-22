import { type DynWinRtValue, WinGuid } from "@microsoft/dynwinrt";
import { DynComMethodSig, DynComUnsafe } from "@microsoft/dynwinrt/com/unsafe";
import { DynComRawMemory } from "@microsoft/dynwinrt/com/unsafe/raw";
import { emptyVariantBytes, numberVariantBytes, propertyKeyBytes, textAddressOf, textVariantBytes } from "#src/win32/property-bytes.js";
import type { PropertyIdentifier } from "#src/win32/property-bytes.js";
import { bindDll, I32, POINTER, POINTER_BYTES, WIDE_CHAR_BYTES, wideMemory } from "#src/win32/win32-calls.js";

// IPropertyStore (propsys.h) over the properties of a shell link or a window.

/** The interface id of `IPropertyStore`. */
export const PROPERTY_STORE_IID = "886d8eeb-8cf2-4446-8d02-cdba1dbdcf99";
const GET_VALUE_SLOT = 5;
const SET_VALUE_SLOT = 6;
const COMMIT_SLOT = 7;

/** The properties of a shell link this package writes (propkey.h). */
export const PropertyKey = {
  TITLE: {
    formatId: "f29f85e0-4ff9-1068-ab91-08002b27b3d9",
    propertyId: 2
  },
  APP_USER_MODEL_ID: {
    formatId: "9f4c2855-9f79-4b39-a8d0-e1d42de1d5f3",
    propertyId: 5
  }
} as const satisfies Record<string, PropertyIdentifier>;

function keyAndValue() {
  return new DynComMethodSig()
    .addIn(DynComUnsafe.unclassifiedPointerType())
    .addIn(DynComUnsafe.unclassifiedPointerType());
}

function memoryOf(bytes: Buffer) {
  const memory = DynComRawMemory.allocate(bytes.length, POINTER_BYTES);
  memory.writeBytes(0, bytes);
  return memory;
}

/**
 * Reads and writes properties of a COM object that has a property store.
 * Nothing is bound until this is called.
 *
 * @returns The interface id to query for, and the calls.
 */
export function createPropertyStore() {
  const iid = WinGuid.parse(PROPERTY_STORE_IID);
  const methods = DynComUnsafe.registerIUnknownInterface("IPropertyStore", iid)
    .addMethodAt(GET_VALUE_SLOT, "GetValue", keyAndValue())
    .addMethodAt(SET_VALUE_SLOT, "SetValue", keyAndValue())
    .addMethodAt(COMMIT_SLOT, "Commit", new DynComMethodSig());
  const kernel = bindDll({
    dll: "kernel32.dll",
    functions: {
      length: ["lstrlenW", [POINTER], I32]
    }
  });
  const ole = bindDll({
    dll: "ole32.dll",
    functions: {
      clear: ["PropVariantClear", [POINTER], I32]
    }
  });

  // Calls GetValue or SetValue with the key and the variant, and gives back what the variant then holds.
  function invoke({ slot, store, key, variant, use }: {
    slot: number;
    store: DynWinRtValue;
    key: PropertyIdentifier;
    variant: Buffer;
    use?: (variant: DynComRawMemory) => string;
  }) {
    const keyMemory = memoryOf(propertyKeyBytes(key));
    const variantMemory = memoryOf(variant);
    try {
      methods.method(slot).invoke(store, [
        DynComUnsafe.pointer(keyMemory.pointer().address),
        DynComUnsafe.pointer(variantMemory.pointer().address)
      ]);
      return use?.(variantMemory) ?? "";
    } finally {
      variantMemory.release();
      keyMemory.release();
    }
  }

  function takeText(variant: DynComRawMemory) {
    const address = textAddressOf(variant.readBytes(0, emptyVariantBytes().length));
    const isText = address !== undefined;
    if (!isText) {
      return "";
    }

    const bytes = kernel.length(address) * WIDE_CHAR_BYTES;
    const text = DynComRawMemory.fromUnsafeAddress(address, bytes + WIDE_CHAR_BYTES, WIDE_CHAR_BYTES)
      .readBytes(0, bytes)
      .toString("utf16le");
    // The string is the property store's allocation, which clearing the variant frees.
    ole.clear(variant);
    return text;
  }

  return {
    iid,
    setText({ store, key, text }: {
      store: DynWinRtValue;
      key: PropertyIdentifier;
      text: string;
    }) {
      const value = wideMemory(text);
      try {
        invoke({
          slot: SET_VALUE_SLOT,
          store,
          key,
          variant: textVariantBytes(value.pointer().address)
        });
      } finally {
        value.release();
      }
    },
    setNumber({ store, key, value }: {
      store: DynWinRtValue;
      key: PropertyIdentifier;
      value: number;
    }) {
      invoke({
        slot: SET_VALUE_SLOT,
        store,
        key,
        variant: numberVariantBytes(value)
      });
    },
    remove({ store, key }: {
      store: DynWinRtValue;
      key: PropertyIdentifier;
    }) {
      invoke({
        slot: SET_VALUE_SLOT,
        store,
        key,
        variant: emptyVariantBytes()
      });
    },
    commit(store: DynWinRtValue) {
      methods.method(COMMIT_SLOT).invoke(store, []);
    },
    getText({ store, key }: {
      store: DynWinRtValue;
      key: PropertyIdentifier;
    }) {
      return invoke({
        slot: GET_VALUE_SLOT,
        store,
        key,
        variant: emptyVariantBytes(),
        use: takeText
      });
    }
  };
}
