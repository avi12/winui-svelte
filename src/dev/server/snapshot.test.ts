import { externalVersions } from "#src/vite/dev/live/external-versions.js";
import { restoreServerState, serverState } from "./snapshot.ts";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { test } from "node:test";

test("the snapshot is plain data, names the folders svelte, vite and esm-env load from, and restores", () => {
  const externals = externalVersions(() => {});
  try {
    const state = serverState({ externals });
    const cloned = structuredClone(state);
    for (const name of ["svelte", "vite", "esm-env"]) {
      const root = cloned.heldRoots[name];
      assert.ok(root !== undefined && existsSync(root), `${name} has a held root`);
    }

    restoreServerState({
      snapshot: cloned,
      externals
    });
    assert.deepEqual(serverState({ externals }).externals, cloned.externals);
  } finally {
    externals.close();
  }
});
