import { PACKAGE_FOLDERS_VARIABLE } from "#src/vite/hot-swap/package-folders.js";
import { startSwapHarness } from "#test/support/swap-harness.ts";
import assert from "node:assert/strict";
import { once } from "node:events";
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { after, before, test } from "node:test";
import { setTimeout as sleep } from "node:timers/promises";

// Writes the watcher says nothing of: a real dev server, and files written as
// close together as an editor's save and its formatter's.

const DEADLINE_MILLISECONDS = 10_000;
const POLL_MILLISECONDS = 25;
// Inside the 50 ms in which the watcher drops another change to a file
const FORMATTER_DELAY_MILLISECONDS = 15;
let harness: Awaited<ReturnType<typeof startSwapHarness>> | null = null;

function active() {
  assert.ok(harness !== null);
  return harness;
}

function valueModule(value: number) {
  return `export function value() { return ${value}; }\n`;
}

interface Valued {
  readonly value: () => number;
}

async function settlesAt({ module, value }: {
  readonly module: Valued;
  readonly value: number;
}) {
  const deadline = Date.now() + DEADLINE_MILLISECONDS;
  while (module.value() !== value && Date.now() < deadline) {
    await sleep(POLL_MILLISECONDS);
  }

  assert.equal(module.value(), value);
}

before(async () => {
  harness = await startSwapHarness("missed-writes");
  await active().settle();
});

after(async () => {
  delete process.env[PACKAGE_FOLDERS_VARIABLE];
  await harness?.close();
});

test("a file written again right after its change was taken swaps to the last write", async () => {
  const file = active().write({
    name: "formatted.js",
    code: valueModule(1)
  });
  const module = await active().runner.import<Valued>(file);
  await active().settle();
  for (const round of [1, 2, 3]) {
    const changed = once(active().server.watcher, "change");
    writeFileSync(file, valueModule(round * 10));
    await changed;
    await sleep(FORMATTER_DELAY_MILLISECONDS);
    writeFileSync(file, valueModule(round * 10 + 1));
    await settlesAt({
      module,
      value: round * 10 + 1
    });
    await active().settle();
  }
});

test("a file written again before the watcher told of the first write swaps to the last one", async () => {
  const file = active().write({
    name: "new.js",
    code: valueModule(1)
  });
  const module = await active().runner.import<Valued>(file);
  writeFileSync(file, valueModule(2));
  await settlesAt({
    module,
    value: 2
  });
});

test("so does a file of the package", async () => {
  const library = path.join(active().root, "library");
  mkdirSync(library);
  process.env[PACKAGE_FOLDERS_VARIABLE] = library;
  await active().settle();
  const file = active().write({
    name: "library/new.js",
    code: valueModule(1)
  });
  const module = await active().runner.import<Valued>(file);
  writeFileSync(file, valueModule(2));
  await settlesAt({
    module,
    value: 2
  });
});
