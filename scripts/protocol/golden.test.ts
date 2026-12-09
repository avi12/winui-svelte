import { LIVE_EVENT } from "#src/vite/dev/live/protocol.generated.js";
import { parseSwapResult } from "#src/vite/dev/swap/state/swap-result.js";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { z } from "zod";

const GOLDEN = new URL("../../test/golden/", import.meta.url);
const CONTRACT = new URL("../../protocol/contract.json", import.meta.url);
const fixtureSchema = z.object({
  event: z.string(),
  payload: z.unknown()
});
const contractSchema = z.object({ liveEvents: z.record(z.string(), z.string()) });
const fixtures = readdirSync(GOLDEN).filter(name => name.endsWith(".json")).map(name => ({
  name,
  text: readFileSync(new URL(name, GOLDEN), "utf8").trim()
}));

test("there is a fixture for every live event", () => {
  const covered = new Set(fixtures.map(({ text }) => fixtureSchema.parse(JSON.parse(text)).event));
  assert.deepEqual([...covered].sort(), Object.values(LIVE_EVENT).sort());
});

test("the generated TypeScript names are the contract's", () => {
  assert.deepEqual(LIVE_EVENT, contractSchema.parse(JSON.parse(readFileSync(CONTRACT, "utf8"))).liveEvents);
});

for (const { name, text } of fixtures) {
  test(`${name} round trips unchanged`, () => {
    const { event, payload } = fixtureSchema.parse(JSON.parse(text));
    assert.ok(Object.values(LIVE_EVENT).includes(event as never), `${event} is in the contract`);
    const rewritten = JSON.stringify({
      event,
      payload
    });
    assert.equal(rewritten, text);

    if (event === LIVE_EVENT.SWAP_RESULT) {
      assert.deepEqual(parseSwapResult(JSON.stringify(payload)), payload);
    }
  });
}
