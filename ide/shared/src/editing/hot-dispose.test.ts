import assert from "node:assert/strict";
import { test } from "node:test";

import { releaseOnHotSwap } from "winui-svelte-ide/editing/hot-dispose.ts";

test("the release runs when the dev runtime disposes the module, and nothing happens without one", () => {
  const disposers: (() => void)[] = [];
  let isReleased = false;
  const hot = {
    dispose(callback: () => void) {
      disposers.push(callback);
    }
  };
  releaseOnHotSwap({
    meta: Object.assign(Object.create(import.meta), { hot }),
    release() {
      isReleased = true;
    }
  });
  for (const dispose of disposers) {
    dispose();
  }

  assert.equal(isReleased, true);
  assert.doesNotThrow(() => releaseOnHotSwap({
    meta: import.meta,
    release() {}
  }));
});
