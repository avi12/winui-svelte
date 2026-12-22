import { DynWinRtValue } from "@microsoft/dynwinrt";
import { DynComMethodSig, DynComUnsafe, WinGuid } from "@microsoft/dynwinrt/com/unsafe";
import { DynComRawMemory, DynComRawOwnedComPointer } from "@microsoft/dynwinrt/com/unsafe/raw";
import { read } from "#src/renderer/host/values/reflect.js";
import { POINTER_BYTES } from "#src/win32/win32-calls.js";
import { AudioBufferAccessMode } from "#winui/windows/media/AudioBufferAccessMode";
import { AudioFrame } from "#winui/windows/media/AudioFrame";
import { IClosable } from "#winui/windows/foundation/IClosable";

// An AudioFrame's samples have no member to read or write them: the way in is
// the IMemoryBufferByteAccess interface of its buffer's reference, whose
// GetBuffer(BYTE** value, UINT32* capacity) gives the address. The frame stays
// locked until the reference's interface, the reference and the buffer are
// all released, and a frame still locked makes addFrame fail with 0x80070005,
// so this is the one place that touches them.

const IMEMORY_BUFFER_BYTE_ACCESS = WinGuid.parse("5b0d3235-4dba-4d44-865e-8f1d0e4fd04d");
// IUnknown has three methods, so GetBuffer is slot 3
const GET_BUFFER_SLOT = 3;
const NATIVE_OBJECT = "_obj";
const BYTE_ALIGNMENT = 1;
const CAPACITY_BYTES = 4;
const FLOAT32_BYTES = 4;

function getBufferMethod() {
  return DynComUnsafe.registerIUnknownInterface("IMemoryBufferByteAccess", IMEMORY_BUFFER_BYTE_ACCESS)
    .addMethodAt(
      GET_BUFFER_SLOT,
      "GetBuffer",
      new DynComMethodSig().addIn(DynComUnsafe.unclassifiedPointerType()).addIn(DynComUnsafe.unclassifiedPointerType())
    )
    .method(GET_BUFFER_SLOT);
}

/** A locked frame's bytes: `length` are in use, of the `memory` it holds. */
interface FrameBytes {
  readonly memory: DynComRawMemory;
  readonly length: number;
}

function withBytes<Result>({ frame, mode, run }: {
  frame: AudioFrame;
  mode: AudioBufferAccessMode;
  run: (bytes: FrameBytes) => Result;
}) {
  const buffer = frame.lockBuffer(mode);
  const reference = buffer.createReference();
  const native = read(reference, NATIVE_OBJECT);
  const isNative = native instanceof DynWinRtValue;
  const managed = isNative ? DynComRawOwnedComPointer.queryInterface(native, IMEMORY_BUFFER_BYTE_ACCESS).intoManaged(IMEMORY_BUFFER_BYTE_ACCESS) : undefined;
  const out = DynComRawMemory.allocate(POINTER_BYTES + CAPACITY_BYTES, POINTER_BYTES);
  let memory: DynComRawMemory | undefined;
  try {
    if (!managed) {
      throw new TypeError("The audio buffer is not a WinRT object");
    }

    getBufferMethod().invoke(managed, [
      DynComUnsafe.pointer(out.pointer().address),
      DynComUnsafe.pointer(out.pointer(POINTER_BYTES).address)
    ]);
    memory = DynComRawMemory.fromUnsafeAddress(out.readU64(0), out.readU32(POINTER_BYTES), BYTE_ALIGNMENT);
    return run({
      memory,
      length: buffer.length
    });
  } finally {
    memory?.release();
    out.release();
    managed?.release();

    if (isNative) {
      IClosable.from(native).close();
    }

    buffer.close();
  }
}

/**
 * Copies the samples out of a frame the graph produced, then releases it.
 *
 * @param frame - A frame from `AudioFrameOutputNode.getFrame()`, float32 samples.
 * @returns Its interleaved samples.
 */
export function readFrameSamples(frame: AudioFrame) {
  try {
    return withBytes({
      frame,
      mode: AudioBufferAccessMode.Read,
      run({ memory, length }) {
        const bytes = new Uint8Array(memory.readBytes(0, length));
        return new Float32Array(bytes.buffer, 0, Math.floor(bytes.byteLength / FLOAT32_BYTES));
      }
    });
  } finally {
    frame.close();
  }
}

/**
 * A frame holding samples, for `AudioFrameInputNode.addFrame`.
 *
 * @param samples - Interleaved float32 samples.
 * @returns The frame, unlocked and ready to add.
 */
export function frameOfSamples(samples: Float32Array) {
  const byteLength = samples.length * FLOAT32_BYTES;
  const frame = new AudioFrame(byteLength);
  withBytes({
    frame,
    mode: AudioBufferAccessMode.Write,
    run({ memory }) {
      memory.writeBytes(0, Buffer.from(samples.buffer, samples.byteOffset, byteLength));
    }
  });
  return frame;
}
