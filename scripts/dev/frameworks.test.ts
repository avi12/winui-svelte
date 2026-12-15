import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { type Framework, FrameworkSource, installedAt, linkLocal, sourceOf, unlinkLocal } from "#scripts/dev/frameworks.ts";

const FRAMEWORK: Framework = {
  name: "demo-svelte",
  sibling: "demo-svelte",
  consumers: [".", "ide/plugin"]
};

function checkout() {
  const base = mkdtempSync(path.join(tmpdir(), "frameworks-"));
  const root = path.join(base, "app");
  mkdirSync(path.join(base, "demo-svelte"), { recursive: true });
  for (const consumer of FRAMEWORK.consumers) {
    mkdirSync(
      installedAt({
      root,
      consumer,
      framework: FRAMEWORK
    }), { recursive: true }
    );
  }

  return {
    base,
    root
  };
}

test("an installed copy reads as npm, a linked sibling as local, and unlinking returns to npm", () => {
  const { base, root } = checkout();
  try {
    function read() {
      return FRAMEWORK.consumers.map(consumer => sourceOf({
        root,
        consumer,
        framework: FRAMEWORK
      }));
    }

    assert.deepEqual(read(), [FrameworkSource.NPM, FrameworkSource.NPM]);
    linkLocal({
      root,
      framework: FRAMEWORK
    });
    assert.deepEqual(read(), [FrameworkSource.LOCAL, FrameworkSource.LOCAL]);
    unlinkLocal({
      root,
      framework: FRAMEWORK
    });
    assert.deepEqual(read(), [FrameworkSource.NPM, FrameworkSource.NPM]);
  } finally {
    rmSync(base, { recursive: true });
  }
});

test("linking names the missing sibling checkout", () => {
  const { base, root } = checkout();
  try {
    assert.throws(() => linkLocal({
      root,
      framework: {
        ...FRAMEWORK,
        sibling: "absent-svelte"
      }
    }), /absent-svelte does not exist/u);
  } finally {
    rmSync(base, { recursive: true });
  }
});
