import { type DynWinRtValue, WinGuid } from "@microsoft/dynwinrt";
import { DynComMethodSig, DynComUnsafe } from "@microsoft/dynwinrt/com/unsafe";
import { DynComRawMemory } from "@microsoft/dynwinrt/com/unsafe/raw";
import { bindDll, I32, POINTER, POINTER_BYTES, WIDE_CHAR_BYTES, wideMemory } from "#src/win32/win32-calls.js";

// IPropertyStore (propsys.h) over the string properties of a shell link. A
// PROPERTYKEY is a GUID and a number; a string PROPVARIANT is VT_LPWSTR and a
// pointer.

const IID_PROPERTY_STORE_TEXT = "886d8eeb-8cf2-4446-8d02-cdba1dbdcf99";
const GET_VALUE_SLOT = 5;
const SET_VALUE_SLOT = 6;
const COMMIT_SLOT = 7;

const PROPERTY_KEY_BYTES = 24;
const PROPVARIANT_BYTES = 24;
const VT_LPWSTR = 31;
const OFFSET_VARIANT_VALUE = 8;
const OFFSET_KEY_DATA2 = 4;
const OFFSET_KEY_DATA3 = 6;
const OFFSET_KEY_DATA4 = 8;
const OFFSET_KEY_PROPERTY = 16;

/** The properties of a shell link this package writes (propkey.h). */
export const PropertyKey = {
  TITLE: {
    data1: 0xF2_9F_85_E0,
    data2: 0x4F_F9,
    data3: 0x10_68,
    data4: "AB9108002B27B3D9",
    property: 2
  },
  APP_USER_MODEL_ID: {
    data1: 0x9F_4C_28_55,
    data2: 0x9F_79,
    data3: 0x4B_39,
    data4: "A8D0E1D42DE1D5F3",
    property: 5
  }
} as const;

type PropertyKey = (typeof PropertyKey)[keyof typeof PropertyKey];

function keyAndValue() {
  return new DynComMethodSig()
    .addIn(DynComUnsafe.unclassifiedPointerType())
    .addIn(DynComUnsafe.unclassifiedPointerType());
}

/**
 * Reads and writes string properties of a COM object that has a property
 * store. Nothing is bound until this is called.
 *
 * @returns The interface id to query for, and the calls.
 */
export function createPropertyStore() {
  const iid = WinGuid.parse(IID_PROPERTY_STORE_TEXT);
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

  function withKeyAndVariant<T>({ key, use }: {
    key: PropertyKey;
    use: (options: {
      keyPointer: DynWinRtValue;
      variant: DynComRawMemory;
    }) => T;
  }) {
    const keyMemory = DynComRawMemory.allocate(PROPERTY_KEY_BYTES, POINTER_BYTES);
    const variant = DynComRawMemory.allocate(PROPVARIANT_BYTES, POINTER_BYTES);
    try {
      keyMemory.writeU32(0, key.data1);
      keyMemory.writeU16(OFFSET_KEY_DATA2, key.data2);
      keyMemory.writeU16(OFFSET_KEY_DATA3, key.data3);
      keyMemory.writeBytes(OFFSET_KEY_DATA4, Buffer.from(key.data4, "hex"));
      keyMemory.writeU32(OFFSET_KEY_PROPERTY, key.property);
      variant.writeBytes(0, Buffer.alloc(PROPVARIANT_BYTES));
      return use({
        keyPointer: DynComUnsafe.pointer(keyMemory.pointer().address),
        variant
      });
    } finally {
      variant.release();
      keyMemory.release();
    }
  }

  return {
    iid,
    setText({ store, key, text }: {
      store: DynWinRtValue;
      key: PropertyKey;
      text: string;
    }) {
      const value = wideMemory(text);
      try {
        withKeyAndVariant({
          key,
          use({ keyPointer, variant }) {
            variant.writeU16(0, VT_LPWSTR);
            variant.writeU64(OFFSET_VARIANT_VALUE, value.pointer().address);
            methods.method(SET_VALUE_SLOT).invoke(store, [keyPointer, DynComUnsafe.pointer(variant.pointer().address)]);
          }
        });
      } finally {
        value.release();
      }
    },
    commit(store: DynWinRtValue) {
      methods.method(COMMIT_SLOT).invoke(store, []);
    },
    getText({ store, key }: {
      store: DynWinRtValue;
      key: PropertyKey;
    }) {
      return withKeyAndVariant({
        key,
        use({ keyPointer, variant }) {
          methods.method(GET_VALUE_SLOT).invoke(store, [keyPointer, DynComUnsafe.pointer(variant.pointer().address)]);
          const isText = variant.readU16(0) === VT_LPWSTR;
          if (!isText) {
            return "";
          }

          const address = variant.readU64(OFFSET_VARIANT_VALUE);
          const bytes = kernel.length(address) * WIDE_CHAR_BYTES;
          const text = DynComRawMemory.fromUnsafeAddress(address, bytes + WIDE_CHAR_BYTES, WIDE_CHAR_BYTES)
            .readBytes(0, bytes)
            .toString("utf16le");
          // The string is the property store's allocation, which clearing the variant frees.
          ole.clear(variant);
          return text;
        }
      });
    }
  };
}
