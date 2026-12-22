import type { DynWinRtValue } from "@microsoft/dynwinrt";
import { DynComUnsafe } from "@microsoft/dynwinrt/com/unsafe";
import { GUID_BYTES, guidBytes } from "#src/win32/guid-bytes.js";
import type { PropertyIdentifier } from "#src/win32/property-bytes.js";
import { createPropertyStore, PROPERTY_STORE_IID } from "#src/win32/property-store.js";
import { bindDll, I32, NO_ADDRESS, POINTER, POINTER_BYTES, withMemory } from "#src/win32/win32-calls.js";

export type { PropertyIdentifier } from "#src/win32/property-bytes.js";

const HEXADECIMAL = 16;
const LARGEST_NUMBER = 0xFF_FF_FF_FF;

/** What `setWindowProperty` takes. */
export interface WindowPropertyOptions {
  /** The handle of a top-level window. */
  readonly hwnd: bigint;
  /** The property: the GUID of its set and its number there, as a Windows header gives them. */
  readonly key: PropertyIdentifier;
  /** An unsigned 32-bit number (`VT_UINT`), a text (`VT_LPWSTR`), or null to remove the property. */
  readonly value: number | string | null;
}

function openStore(hwnd: bigint) {
  const shell32 = bindDll({
    dll: "shell32.dll",
    functions: {
      storeOfWindow: ["SHGetPropertyStoreForWindow", [POINTER, POINTER, POINTER], I32]
    }
  });
  return withMemory({
    size: GUID_BYTES,
    alignment: POINTER_BYTES,
    use: iid => withMemory({
      size: POINTER_BYTES,
      alignment: POINTER_BYTES,
      use(output) {
        iid.writeBytes(0, guidBytes(PROPERTY_STORE_IID));
        output.writeU64(0, NO_ADDRESS);
        const status = shell32.storeOfWindow(hwnd, iid, output);
        const isFailed = status < 0;
        if (isFailed) {
          const code = (status >>> 0).toString(HEXADECIMAL);
          throw new Error(`the window 0x${hwnd.toString(HEXADECIMAL)} has no property store (0x${code})`);
        }

        return output.readU64(0);
      }
    })
  });
}

function withStore<T>({ hwnd, use }: {
  readonly hwnd: bigint;
  readonly use: (options: {
    calls: ReturnType<typeof createPropertyStore>;
    store: DynWinRtValue;
  }) => T;
}) {
  const calls = createPropertyStore();
  const store = DynComUnsafe.adoptOwnedComPointer(openStore(hwnd), calls.iid);
  try {
    return use({
      calls,
      store
    });
  } finally {
    store.release();
  }
}

function assertNumber(value: number) {
  const isUnsigned = Number.isInteger(value) && value >= 0 && value <= LARGEST_NUMBER;
  if (!isUnsigned) {
    throw new RangeError(`a window property takes a whole number from 0 to ${LARGEST_NUMBER}, not ${value}`);
  }
}

/**
 * Sets one value in a window's property store (`SHGetPropertyStoreForWindow`),
 * which the shell reads: the app id its taskbar button groups under, or an
 * opt-in that Windows documents as a window property. The value lives as long
 * as the window: set it again on a window that is made again.
 *
 * @param options - The window, the property and its value.
 * @throws {RangeError} For a number that is not an unsigned 32-bit one.
 * @throws {Error} When the handle is not a window that can have properties, or the shell refuses the value.
 */
export function setWindowProperty({ hwnd, key, value }: WindowPropertyOptions) {
  if (typeof value === "number") {
    assertNumber(value);
  }

  withStore({
    hwnd,
    use({ calls, store }) {
      if (typeof value === "number") {
        calls.setNumber({
          store,
          key,
          value
        });
      } else if (typeof value === "string") {
        calls.setText({
          store,
          key,
          text: value
        });
      } else {
        calls.remove({
          store,
          key
        });
      }

      calls.commit(store);
    }
  });
}

/**
 * Reads one value of a window's property store. The store keeps a number as
 * its decimal text, so that is what comes back for it.
 *
 * @param options - The window and the property.
 * @returns The text, or an empty one for a property that is not set.
 */
export function windowPropertyText({ hwnd, key }: Pick<WindowPropertyOptions, "hwnd" | "key">) {
  return withStore({
    hwnd,
    use: ({ calls, store }) => calls.getText({
      store,
      key
    })
  });
}
