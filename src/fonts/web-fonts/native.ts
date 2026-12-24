import { DynWinRtValue, WinGuid } from "@microsoft/dynwinrt";
import { DynCom, DynComMethodSig, DynComUnsafe } from "@microsoft/dynwinrt/com/unsafe";
import { DynComRawMemory } from "@microsoft/dynwinrt/com/unsafe/raw";
import { guidBytes } from "#src/win32/guid-bytes.js";
import { bindDll, I32, POINTER, POINTER_BYTES, withMemory } from "#src/win32/win32-calls.js";

// DirectWrite unpacks a WOFF or a WOFF2 file into the TrueType or OpenType font
// inside it (IDWriteFactory5, dwrite_3.h). Neither interface has a WinRT form,
// so their methods are declared here at their vtable slots, IUnknown's three
// first. dwrite.dll is the system's, and is bound when a font is unpacked.

const FACTORY_ID = "958db99a-be2a-4f09-af7d-65189803d1d3";
const STREAM_ID = "6d4865fe-0ab8-4d91-8f62-5dd6be34a3e0";
const SHARED_FACTORY = 0;
const HEXADECIMAL = 16;

const UNPACK_FONT_FILE_SLOT = 47;
const READ_FRAGMENT_SLOT = 3;
const RELEASE_FRAGMENT_SLOT = 4;
const FILE_SIZE_SLOT = 5;

/** How a font file is packed: DirectWrite's DWRITE_CONTAINER_TYPE. */
export const FontContainer = {
  WOFF: 1,
  WOFF2: 2
} as const;

/** One of the containers in `FontContainer`. */
export type FontContainer = (typeof FontContainer)[keyof typeof FontContainer];

function pointer() {
  return DynComUnsafe.unclassifiedPointerType();
}

function factoryMethods() {
  const unpack = new DynComMethodSig()
    .addIn(DynCom.i32Type())
    .addIn(pointer())
    .addIn(DynCom.u32Type())
    .addIn(pointer());
  return DynComUnsafe.registerIUnknownInterface("IDWriteFactory5", WinGuid.parse(FACTORY_ID))
    .addMethodAt(UNPACK_FONT_FILE_SLOT, "UnpackFontFile", unpack);
}

function streamMethods() {
  const read = new DynComMethodSig()
    .addIn(pointer())
    .addIn(DynCom.u64Type())
    .addIn(DynCom.u64Type())
    .addIn(pointer());
  return DynComUnsafe.registerIUnknownInterface("IDWriteFontFileStream", WinGuid.parse(STREAM_ID))
    .addMethodAt(READ_FRAGMENT_SLOT, "ReadFileFragment", read)
    .addMethodAt(RELEASE_FRAGMENT_SLOT, "ReleaseFileFragment", new DynComMethodSig().addIn(DynCom.u64Type()))
    .addMethodAt(FILE_SIZE_SLOT, "GetFileSize", new DynComMethodSig().addIn(pointer()));
}

function addressOf({ memory, offset = 0 }: {
  memory: DynComRawMemory;
  offset?: number;
}) {
  return DynComUnsafe.pointer(memory.pointer(offset).address);
}

function createFactory() {
  const { create } = bindDll({
    dll: "dwrite.dll",
    functions: {
      create: ["DWriteCreateFactory", [I32, POINTER, POINTER], I32]
    }
  });
  const identifier = guidBytes(FACTORY_ID);
  return withMemory({
    size: identifier.length + POINTER_BYTES,
    alignment: POINTER_BYTES,
    use(memory) {
      memory.writeBytes(0, identifier);

      const status = create(SHARED_FACTORY, memory.pointer().address, memory.pointer(identifier.length).address);
      const isFailed = status < 0;
      if (isFailed) {
        throw new Error(`DWriteCreateFactory failed (0x${(status >>> 0).toString(HEXADECIMAL)})`);
      }

      return DynComUnsafe.adoptOwnedComPointer(memory.readU64(identifier.length), WinGuid.parse(FACTORY_ID));
    }
  });
}

// The whole of the stream DirectWrite unpacked: its bytes stay its own until the fragment is released.
function readStream(stream: DynWinRtValue) {
  const methods = streamMethods();
  return withMemory({
    size: POINTER_BYTES * 2,
    alignment: POINTER_BYTES,
    use(slots) {
      methods.method(FILE_SIZE_SLOT).invoke(stream, [addressOf({ memory: slots })]);
      const size = slots.readU64(0);
      methods.method(READ_FRAGMENT_SLOT).invoke(stream, [
        addressOf({ memory: slots }),
        DynWinRtValue.u64(0n),
        DynWinRtValue.u64(size),
        addressOf({
          memory: slots,
          offset: POINTER_BYTES
        })
      ]);
      try {
        return DynComRawMemory.fromUnsafeAddress(slots.readU64(0), size, 1).readBytes(0, size);
      } finally {
        methods.method(RELEASE_FRAGMENT_SLOT).invoke(stream, [DynWinRtValue.u64(slots.readU64(POINTER_BYTES))]);
      }
    }
  });
}

/**
 * The TrueType or OpenType font packed in a WOFF or WOFF2 file.
 *
 * @param options - The file's bytes, and how they are packed.
 * @returns The bytes of the font.
 * @throws {Error} When DirectWrite cannot read the file.
 */
export function unpackFont({ data, container }: {
  data: Buffer;
  container: FontContainer;
}) {
  const factory = createFactory();
  try {
    return withMemory({
      size: POINTER_BYTES + data.length,
      alignment: POINTER_BYTES,
      use(memory) {
        memory.writeBytes(POINTER_BYTES, data);
        factoryMethods().method(UNPACK_FONT_FILE_SLOT).invoke(factory, [
          DynWinRtValue.i32(container),
          addressOf({
            memory,
            offset: POINTER_BYTES
          }),
          DynWinRtValue.u32(data.length),
          addressOf({ memory })
        ]);
        const stream = DynComUnsafe.adoptOwnedComPointer(memory.readU64(0), WinGuid.parse(STREAM_ID));
        try {
          return readStream(stream);
        } finally {
          stream.release();
        }
      }
    });
  } finally {
    factory.release();
  }
}
