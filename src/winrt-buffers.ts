import { IBuffer } from "#winui/windows/storage/streams/IBuffer";

// The one way bytes cross into and out of WinRT. IBuffer.fromBuffer and
// toBuffer copy in one block; every generated member that takes or fills a byte
// array (DataWriter.writeBytes, DataReader.readBytes, CryptographicBuffer,
// setPixelData) marshals byte by byte, seconds for a few megabytes.

/**
 * The bytes of a WinRT buffer (`IBuffer`), copied once.
 *
 * @param buffer - A buffer WinRT returned.
 * @returns The same bytes as a `Uint8Array`.
 */
export function bytesOf(buffer: IBuffer) {
  const copy = buffer.toBuffer();
  const { buffer: memory, byteOffset, byteLength } = copy;
  // A view, not a second copy: a Node.js Buffer's own `slice` would not copy as a Uint8Array's does.
  return memory instanceof ArrayBuffer ? new Uint8Array(memory, byteOffset, byteLength) : new Uint8Array(copy);
}

/**
 * A WinRT buffer holding a copy of the bytes, to hand to a call that takes an
 * `IBuffer`.
 *
 * @param bytes - The bytes; only the ones a view covers are copied.
 * @returns The buffer.
 */
export function bufferOf(bytes: Uint8Array) {
  return IBuffer.fromBuffer(bytes);
}
