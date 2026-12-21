import { holdOrphans, whenOrphansFree } from "./orphan-hold.ts";
import assert from "node:assert/strict";
import { test } from "node:test";

// Two rebuilds of the module graph back to back: a window orphaned by the
// first closes only once neither holds it, never in the gap between them.
test("an orphaned window waits out every rebuild that holds it, overlapping ones included", () => {
  const closed: string[] = [];
  whenOrphansFree(() => closed.push("free"));
  assert.deepEqual(closed, ["free"], "with no rebuild under way it closes at once");

  const releaseFirst = holdOrphans();
  whenOrphansFree(() => closed.push("orphan"));
  const releaseSecond = holdOrphans();
  releaseFirst();
  assert.deepEqual(closed, ["free"], "the second rebuild still holds it");
  releaseFirst();
  assert.deepEqual(closed, ["free"], "a release counts once");
  releaseSecond();
  assert.deepEqual(closed, ["free", "orphan"], "and it closes when the last lets go, unless the remount took it");
});
