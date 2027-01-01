import { takeClosureReports } from "./report.ts";
import { withPinnedClosures } from "#src/dev/runtime/pinned-closures.js";
import { startSwapHarness } from "#test/support/swap-harness.ts";
import assert from "node:assert/strict";
import { after, before, test } from "node:test";

interface Counter {
  add: () => unknown;
  addLater: () => Promise<unknown>;
}

let harness: Awaited<ReturnType<typeof startSwapHarness>> | null = null;

function active() {
  assert.ok(harness !== null);
  return harness;
}

before(async () => {
  harness = await startSwapHarness("pinned-closures");
  await active().settle();
});

after(async () => {
  await harness?.close();
});

const COUNTER = (body: string) => `export function makeCounter() {
  let total = 0;
${body}
}
`;
const OLD = COUNTER(
              `  function add() { total += 1; return total; }
  return { add, async addLater() { await null; return add(); } };`
            );
const NEW = COUNTER(
              `  let step = 10;
  function add() { total += step; return total; }
  return { add, async addLater() { await null; return add(); } };`
            );

// A counter made before a save that added a variable its `add` reads
async function swappedCounter(name: string) {
  const file = active().write({
    name,
    code: OLD
  });
  const module = await active().runner.import<{ makeCounter: () => Counter }>(file);
  const counter = module.makeCounter();
  assert.equal(counter.add(), 1);
  await active().edit({
    file,
    code: NEW
  });
  return {
    file,
    counter
  };
}

test("a closure called while a stop elsewhere hangs still runs the new code", async () => {
  const { counter } = await swappedCounter("hanging.js");
  void withPinnedClosures(() => new Promise(() => undefined));
  assert.equal(counter.add(), 11);
});

test("closures stay on the old code after an await in the stop, and through stops that overlap", async () => {
  const { counter } = await swappedCounter("awaiting.js");
  const slow = withPinnedClosures(async () => {
    await new Promise(resolve => setTimeout(resolve, 30));
    return counter.addLater();
  });
  const quick = withPinnedClosures(() => counter.add());
  assert.equal(await quick, 2);
  assert.equal(await slow, 3);
  assert.equal(counter.add(), 13);
});

test("closures run the new code again after a stop that threw", async () => {
  const { counter } = await swappedCounter("throwing-stop.js");
  await assert.rejects(async () => {
    await withPinnedClosures(() => {
      counter.add();
      throw new Error("stop failed");
    });
  }, /stop failed/u);
  assert.equal(counter.add(), 12);
});

test("a stop on the old code is not reported as a closure a swap could not reach", async () => {
  const { file, counter } = await swappedCounter("unreported.js");
  await withPinnedClosures(() => [counter.add(), counter.add(), counter.add()]);
  assert.deepEqual(takeClosureReports(file), []);
});
