import { startSwapHarness } from "#test/support/swap-harness.ts";
import assert from "node:assert/strict";
import { after, before, test } from "node:test";

// A module the swap drops (nothing imports it any more) takes its timers with
// it: an interval it started must not go on calling its stale closures.

const TICK_MILLISECONDS = 5;
const WAIT_MILLISECONDS = 100;
const TICKS_KEY = "OWNED_TIMERS_TICKS";
let harness: Awaited<ReturnType<typeof startSwapHarness>> | null = null;

function active() {
  assert.ok(harness !== null);
  return harness;
}

function ticks() {
  return Number(process.env[TICKS_KEY]);
}

function wait() {
  return new Promise(resolve => setTimeout(resolve, WAIT_MILLISECONDS));
}

before(async () => {
  process.env[TICKS_KEY] = "0";
  harness = await startSwapHarness("owned-timers");
  await active().settle();
});

after(async () => {
  await harness?.close();
});

test("a removed module's interval and timeout stop firing", async () => {
  active().write({
    name: "ticker.js",
    code: `const key = ${JSON.stringify(TICKS_KEY)};\nsetInterval(() => { process.env[key] = String(Number(process.env[key]) + 1); }, ${TICK_MILLISECONDS});\nsetTimeout(() => { process.env[key] = String(Number(process.env[key]) + 1000); }, 60_000);\nexport const present = true;\n`
  });
  const parent = active().write({
    name: "parent.js",
    code: "import { present } from \"./ticker.js\";\nexport const seen = present;\n"
  });
  await active().runner.import(parent);
  await wait();
  assert.ok(ticks() > 0, "the interval runs while the module is imported");

  await active().edit({
    file: parent,
    code: "export const seen = false;\n"
  });
  await wait();
  const settled = ticks();
  await wait();

  assert.equal(ticks(), settled, "no tick after the module is removed");
});
