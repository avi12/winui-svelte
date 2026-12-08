import { bufferOf, bytesOf } from "#src/winrt/winrt-buffers.js";
import { Buffer as WinRtBuffer } from "#winui/windows/storage/streams/Buffer";
import { InMemoryRandomAccessStream } from "#winui/windows/storage/streams/InMemoryRandomAccessStream";
import { InputStreamOptions } from "#winui/windows/storage/streams/InputStreamOptions";

const START = 0n;

/** A WinRT stream holding the bytes, at its start: what WinRT decoders (images, Win2D bitmaps) read. */
export async function streamOf(bytes: Uint8Array) {
  const stream = new InMemoryRandomAccessStream();
  await stream.writeAsync(bufferOf(bytes));
  stream.seek(START);
  return stream;
}

/** Everything a WinRT stream holds, from its start. */
export async function bytesOfStream(stream: InMemoryRandomAccessStream) {
  const size = Number(stream.size);
  stream.seek(START);
  return bytesOf(await stream.readAsync(new WinRtBuffer(size), size, InputStreamOptions.None));
}
