import { idleMillisecondsFor, startLibuvWake } from "./libuv-wake.ts";
import { isBun } from "#src/runtime/runtime-engine.js";
import { findLoopCompletionPort, isCompletionPortWaitable, waitForHandle } from "#src/window/native.js";
import assert from "node:assert/strict";
import { readFile } from "node:fs";
import { test } from "node:test";

const WAIT_MILLISECONDS = 5000;
const SOON_MILLISECONDS = 40;
const READ_EVERY_MILLISECONDS = 20;
const WARM_UP_MILLISECONDS = 2000;
const MEASURE_MILLISECONDS = 8000;
const BYTES_PER_MEGABYTE = 1_048_576;
const MILLISECONDS_PER_SECOND = 1000;
// The leak this guards against grew 13.5 MB a second under this load; fixed, it stays flat.
const MAX_GROWTH_MEGABYTES_PER_SECOND = 1;

// A blocking wait right after the read starts: only the read's own completion can end it early.
function isWokenByRead(wake: NonNullable<ReturnType<typeof startLibuvWake>>) {
  return new Promise<boolean>(resolve => {
    setImmediate(() => {
      let isWoken = false;
      readFile(import.meta.filename, () => resolve(isWoken));
      wake.arm();
      isWoken = waitForHandle({
        handle: wake.handle,
        milliseconds: WAIT_MILLISECONDS
      });
      wake.disarm();
    });
  });
}

test("this system's waits can listen to a completion port", () => {
  assert.equal(isCompletionPortWaitable(), true);
});

test("the message wait is given libuv's own port, and a file read ends the wait", async () => {
  const wake = startLibuvWake();
  assert.ok(wake);
  try {
    assert.equal(wake.handle, findLoopCompletionPort());
    assert.equal(await isWokenByRead(wake), true);
  } finally {
    wake.stop();
  }
});

test("where a port cannot be waited on, a thread's event ends the wait", async () => {
  const wake = startLibuvWake({ isPortWaitable: () => false });
  assert.ok(wake);
  assert.notEqual(wake.handle, findLoopCompletionPort());
  try {
    assert.equal(await isWokenByRead(wake), true);
  } finally {
    wake.stop();
  }
});

test("under Bun the thread sleeps no longer than until the runtime's next timer", { skip: !isBun() }, () => {
  const wake = startLibuvWake();
  assert.ok(wake);
  const timer = setTimeout(() => undefined, SOON_MILLISECONDS);
  try {
    assert.ok(wake.idleMilliseconds() <= SOON_MILLISECONDS);
  } finally {
    clearTimeout(timer);
    wake.stop();
  }
});

test("a thread with nothing active sleeps for long", () => {
  assert.equal(idleMillisecondsFor([]), 250);
  assert.equal(idleMillisecondsFor(["TCPSocketWrap", "MessagePort", "ProcessWrap"]), 250, "libuv's I/O wakes the thread itself");
});

test("a timer Node made keeps a short poll, since no one can ask libuv when it fires", () => {
  assert.equal(idleMillisecondsFor(["MessagePort", "Timeout"]), 16);
});

test("a pending immediate means no sleep at all", () => {
  assert.equal(idleMillisecondsFor(["Timeout", "Immediate"]), 0);
});

// The pump's slice: arm, one bounded wait, disarm, then yield to libuv.
function runSlices({ wake, milliseconds }: {
  wake: NonNullable<ReturnType<typeof startLibuvWake>>;
  milliseconds: number;
}) {
  const end = performance.now() + milliseconds;
  return new Promise<void>(resolve => {
    function slice() {
      const isDone = performance.now() >= end;
      if (isDone) {
        resolve();
        return;
      }

      wake.arm();
      waitForHandle({
        handle: wake.handle,
        milliseconds: wake.idleMilliseconds()
      });
      wake.disarm();
      setImmediate(slice);
    }

    slice();
  });
}

test("the helper thread's memory stays flat under a file read every 20 ms", { skip: isBun() ? "Bun has no helper thread to leak from" : false }, async () => {
  const wake = startLibuvWake({ isPortWaitable: () => false });
  assert.ok(wake);
  const reads = setInterval(() => readFile(import.meta.filename, () => undefined), READ_EVERY_MILLISECONDS);
  try {
    await runSlices({
      wake,
      milliseconds: WARM_UP_MILLISECONDS
    });
    const before = process.memoryUsage.rss();
    await runSlices({
      wake,
      milliseconds: MEASURE_MILLISECONDS
    });
    const growth = (process.memoryUsage.rss() - before) / BYTES_PER_MEGABYTE / (MEASURE_MILLISECONDS / MILLISECONDS_PER_SECOND);
    assert.ok(growth < MAX_GROWTH_MEGABYTES_PER_SECOND, `the process grew ${growth.toFixed(2)} MB a second`);
  } finally {
    clearInterval(reads);
    wake.stop();
  }
});
