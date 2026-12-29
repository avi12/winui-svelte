import { PACKAGE_FOLDERS_VARIABLE, packageFolders } from "#src/vite/hot-swap/package-folders.js";
import { externalVersions } from "#src/vite/dev/live/external-versions.js";
import { restoreServerState, serverState } from "./snapshot.ts";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";

test("the snapshot is plain data, names the folders svelte, vite and esm-env load from, and restores", () => {
  const externals = externalVersions(() => {});
  try {
    const state = serverState({
       externals,
       stamps: {} 
    });
    const cloned = structuredClone(state);
    for (const name of ["svelte", "vite", "esm-env"]) {
      const root = cloned.heldRoots[name];
      assert.ok(root !== undefined && existsSync(root), `${name} has a held root`);
    }

    restoreServerState({
      snapshot: cloned,
      externals
    });
    assert.deepEqual(
      serverState({
       externals,
       stamps: {} 
    }).externals, cloned.externals
    );
  } finally {
    externals.close();
  }
});

test("a generation that takes over knows the folders of the package code the threads run, which the next one is not in", () => {
  const externals = externalVersions(() => {});
  const saved = process.env[PACKAGE_FOLDERS_VARIABLE];
  const elsewhere = path.join(import.meta.dirname, "linked", "dist");
  try {
    const state = structuredClone(
                    serverState({
       externals,
       stamps: {} 
    })
                  );
    assert.equal(packageFolders().includes(elsewhere), false);
    restoreServerState({
      snapshot: {
        ...state,
        packageFolders: [elsewhere]
      },
      externals
    });
    assert.equal(packageFolders().includes(elsewhere), true);
  } finally {
    externals.close();

    if (saved === undefined) {
      delete process.env[PACKAGE_FOLDERS_VARIABLE];
    } else {
      process.env[PACKAGE_FOLDERS_VARIABLE] = saved;
    }
  }
});
