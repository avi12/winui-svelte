import { DynWinRtValue, WinGuid } from "@microsoft/dynwinrt";
import { DynComMethodSig, DynComUnsafe } from "@microsoft/dynwinrt/com/unsafe";
import { DynComRawMemory, DynComRawOwnedComPointer } from "@microsoft/dynwinrt/com/unsafe/raw";
import { LENS_SHARE, magnifierPixels } from "./cursor-pixels.ts";
import { createPixelIconCalls } from "#src/win32/win32-icons.js";
import { bindDll, I32, NO_ADDRESS, POINTER, POINTER_BYTES, U32, withMemory } from "#src/win32/win32-calls.js";
import { DrawnCursor } from "#src/css/translate/state/cursor-properties.js";
import type { CursorImage } from "#src/css/translate/state/cursor-properties.js";
import { projectAs } from "#winui/lifetime";
import { IID_InputCursor, InputCursor } from "#winui/microsoft/ui/input/InputCursor";

// Cursors Windows has no shape for, as an HCURSOR: a .cur or .ani file, an
// empty cursor and the magnifiers. IInputCursorStaticsInterop, which is in no
// Windows metadata, makes an InputCursor of one (Microsoft.UI.Input.InputCursor.Interop.h).

const RUNTIME_CLASS = "Microsoft.UI.Input.InputCursor";
const INTEROP_NAME = "IInputCursorStaticsInterop";
const INTEROP_IID = "ac6f5065-90c4-46ce-beb7-05e138e54117";
// Its only method, after the six of IInspectable
const CREATE_SLOT = 6;

const IMAGE_CURSOR = 2;
const LOAD_FROM_FILE = 0x10;
const DEFAULT_SIZE = 0x40;
const SM_CXCURSOR = 13;
const BITS_PER_BYTE = 8;
const TRANSPARENT_BITS = 0xFF;
// ICONINFO: whether it is an icon, the hot spot, then the mask and the color bitmaps
const ICON_INFO_SIZE = 32;
const OFFSET_IS_ICON = 0;
const OFFSET_HOTSPOT_X = 4;
const OFFSET_HOTSPOT_Y = 8;
const OFFSET_MASK = 16;
const OFFSET_COLOR = 24;

function createCalls() {
  return {
    ...bindDll({
      dll: "user32.dll",
      functions: {
        loadImage: ["LoadImageW", [POINTER, POINTER, U32, I32, I32, U32], POINTER],
        createCursor: ["CreateCursor", [POINTER, I32, I32, I32, I32, POINTER, POINTER], POINTER],
        getIconInfo: ["GetIconInfo", [POINTER, POINTER], I32],
        createIconIndirect: ["CreateIconIndirect", [POINTER], POINTER],
        destroyIcon: ["DestroyIcon", [POINTER], I32],
        systemDpi: ["GetDpiForSystem", [], U32],
        metricsForDpi: ["GetSystemMetricsForDpi", [I32, U32], I32]
      }
    }),
    ...bindDll({
      dll: "gdi32.dll",
      functions: {
         deleteObject: ["DeleteObject", [POINTER], I32] 
      }
    })
  };
}

let calls: ReturnType<typeof createCalls> | null = null;

function nativeCalls() {
  calls ??= createCalls();
  return calls;
}

function pointerArguments() {
  const pointer = DynComUnsafe.unclassifiedPointerType();
  return new DynComMethodSig().addIn(pointer).addIn(pointer);
}

// The InputCursor of an HCURSOR, which lives as long as the cursor is shown.
function cursorOfHandle(handle: bigint) {
  const iid = WinGuid.parse(INTEROP_IID);
  const factory = DynWinRtValue.activationFactory(RUNTIME_CLASS);
  const statics = DynComRawOwnedComPointer.queryInterface(factory, iid).intoManaged(iid);
  const result = DynComRawMemory.allocate(POINTER_BYTES, POINTER_BYTES);
  try {
    DynComUnsafe.registerIUnknownInterface(INTEROP_NAME, iid)
      .addMethodAt(CREATE_SLOT, "CreateFromHCursor", pointerArguments())
      .method(CREATE_SLOT)
      .invoke(statics, [DynComUnsafe.pointer(handle), DynComUnsafe.pointer(result.pointer().address)]);
    return projectAs(DynComUnsafe.adoptOwnedComPointer(result.readU64(0), IID_InputCursor), InputCursor);
  } finally {
    result.release();
    statics.release();
  }
}

// The icon or cursor as a cursor with this hot spot; the one it was made from is let go of.
function withHotspot({ handle, x, y }: {
  handle: bigint;
  x: number;
  y: number;
}) {
  const { getIconInfo, createIconIndirect, destroyIcon, deleteObject } = nativeCalls();
  return withMemory({
    size: ICON_INFO_SIZE,
    alignment: POINTER_BYTES,
    use(info) {
      const { address } = info.pointer();
      const isRead = getIconInfo(handle, address) !== 0;
      if (!isRead) {
        return handle;
      }

      info.writeU32(OFFSET_IS_ICON, 0);
      info.writeU32(OFFSET_HOTSPOT_X, Math.round(x));
      info.writeU32(OFFSET_HOTSPOT_Y, Math.round(y));
      const moved = createIconIndirect(address);
      deleteObject(info.readU64(OFFSET_MASK));
      deleteObject(info.readU64(OFFSET_COLOR));
      destroyIcon(handle);
      return moved;
    }
  });
}

function emptyCursor() {
  const { createCursor } = nativeCalls();
  const size = cursorSize();
  const plane = size * Math.ceil(size / BITS_PER_BYTE / 2) * 2;
  return withMemory({
    size: 2 * plane,
    alignment: POINTER_BYTES,
    use(memory) {
      // All ones in the first plane keep the screen, all zeros in the second add nothing to it
      memory.writeBytes(0, Buffer.concat([Buffer.alloc(plane, TRANSPARENT_BITS), Buffer.alloc(plane)]));
      const { address } = memory.pointer();
      return createCursor(null, 0, 0, size, size, address, address + BigInt(plane));
    }
  });
}

function cursorSize() {
  const { metricsForDpi, systemDpi } = nativeCalls();
  return metricsForDpi(SM_CXCURSOR, systemDpi());
}

function magnifier(isPlus: boolean) {
  const size = cursorSize();
  return withHotspot({
    handle: createPixelIconCalls().createIcon(
      magnifierPixels({
        size,
        isPlus
      })
    ),
    x: size * LENS_SHARE,
    y: size * LENS_SHARE
  });
}

/** The InputCursor of a `DrawnCursor`, or null for a name that is not one. */
export function drawnCursor(name: string) {
  const isEmpty = name === DrawnCursor.NONE;
  if (isEmpty) {
    return cursorOfHandle(emptyCursor());
  }

  const isMagnifier = name === DrawnCursor.ZOOM_IN || name === DrawnCursor.ZOOM_OUT;
  return isMagnifier ? cursorOfHandle(magnifier(name === DrawnCursor.ZOOM_IN)) : null;
}

/** The InputCursor of a .cur or .ani file, with the hot spot moved where one is given; null for a file Windows cannot load. */
export function fileCursor({ file, hotspot }: CursorImage) {
  const loaded = nativeCalls().loadImage(null, file, IMAGE_CURSOR, 0, 0, LOAD_FROM_FILE | DEFAULT_SIZE);
  const isMissing = loaded === NO_ADDRESS;
  if (isMissing) {
    return null;
  }

  return cursorOfHandle(
           hotspot === null ? loaded : withHotspot({
    handle: loaded,
    ...hotspot
  })
         );
}
