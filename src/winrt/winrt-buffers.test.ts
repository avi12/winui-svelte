import { bytesOfStream, streamOf } from "#src/components/elements/byte-stream.js";
import { bufferOf, bytesOf } from "#src/winrt/winrt-buffers.js";
import { roInitialize } from "@microsoft/dynwinrt";
import assert from "node:assert/strict";
import test from "node:test";

const IS_AVAILABLE = process.platform === "win32";
const LARGE_BYTES = 16 * 1024 * 1024;
// Far above the milliseconds a block copy takes, far below the seconds a byte-by-byte one does.
const BUDGET_MS = 1000;
if (IS_AVAILABLE) {
  roInitialize();
}

function patterned(length: number) {
  return new Uint8Array(length).map((_, i) => i % 251);
}

test("a view with an offset copies only the bytes it covers", { skip: !IS_AVAILABLE }, async () => {
  const view = patterned(32).subarray(5, 12);
  assert.deepEqual(bytesOf(bufferOf(view)), Uint8Array.from(view));
  assert.deepEqual(await bytesOfStream(await streamOf(view)), Uint8Array.from(view));
});

test("no bytes make an empty buffer and an empty stream", { skip: !IS_AVAILABLE }, async () => {
  assert.equal(bufferOf(new Uint8Array()).length, 0);
  assert.deepEqual(bytesOf(bufferOf(new Uint8Array())), new Uint8Array());
  assert.deepEqual(await bytesOfStream(await streamOf(new Uint8Array())), new Uint8Array());
});

test("the buffer and the bytes read back are copies", { skip: !IS_AVAILABLE }, () => {
  const source = Uint8Array.of(1, 2, 3);
  const buffer = bufferOf(source);
  source.fill(9);
  const first = bytesOf(buffer);
  first.slice(0).fill(7);
  first.fill(8);
  assert.deepEqual(bytesOf(buffer), Uint8Array.of(1, 2, 3));
});

test("16 MB cross both ways intact and fast", { skip: !IS_AVAILABLE }, async () => {
  const source = patterned(LARGE_BYTES);
  const start = performance.now();
  const viaBuffer = bytesOf(bufferOf(source));
  const viaStream = await bytesOfStream(await streamOf(source));
  const elapsed = performance.now() - start;
  assert.equal(Buffer.compare(viaBuffer, source), 0);
  assert.equal(Buffer.compare(viaStream, source), 0);
  assert.ok(elapsed < BUDGET_MS, `took ${elapsed} ms`);
});
