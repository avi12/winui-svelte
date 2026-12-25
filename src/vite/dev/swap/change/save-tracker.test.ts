import { createSaveTracker } from "./save-tracker.ts";
import assert from "node:assert/strict";
import { test } from "node:test";

test("a save is in flight until its handler is done and the thread's next turn has passed", async () => {
  const saves = createSaveTracker();
  assert.equal(saves.isInFlight, false);
  const end = saves.begin();
  assert.equal(saves.isInFlight, true);
  end();
  end();
  assert.equal(saves.isInFlight, true);
  await new Promise(resolve => setImmediate(resolve));
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(saves.isInFlight, false);
});
