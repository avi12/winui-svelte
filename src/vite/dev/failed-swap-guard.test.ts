import { guardFailedSwaps } from "./failed-swap-guard.ts";
import type { SwapResult } from "./swap/state/swap-result.ts";
import { SwapResultKind } from "./swap/state/swap-result.ts";
import assert from "node:assert/strict";
import { test } from "node:test";
import type { ModuleEvaluator } from "vite/module-runner";
import { createNodeImportMeta, ModuleRunner } from "vite/module-runner";

const evaluator: ModuleEvaluator = {
  startOffset: 0,
  runInlinedModule: () => Promise.resolve(),
  runExternalModule: () => Promise.resolve({})
};

// A runner whose update seams (private in Vite's types) are stubbed before the guard wraps them.
function guarded({ isThrowing }: { readonly isThrowing: boolean }) {
  const runner = new ModuleRunner({
    transport: {
      connect() {},
      send() {}
    },
    createImportMeta: createNodeImportMeta,
    hmr: true
  }, evaluator);
  const { hmrClient } = runner;
  assert.ok(hmrClient);
  let applications = 0;
  Object.assign(hmrClient, {
    importUpdatedModule() {
      return isThrowing ? Promise.reject(new Error("does not compile")) : Promise.resolve({});
    },
    async fetchUpdate(this: { importUpdatedModule(): Promise<unknown> }) {
      await this.importUpdatedModule().catch(() => undefined);
      return () => {
        applications += 1;
      };
    }
  });
  const results: SwapResult[] = [];
  guardFailedSwaps({
    hmrClient,
    onResult: result => results.push(result)
  });
  return {
    results,
    applications: () => applications,
    async update() {
      const apply = await Object.getOwnPropertyDescriptor(hmrClient, "fetchUpdate")?.value({});
      await apply?.();
    }
  };
}

test("a swap that imports is applied and reported as applied", async () => {
  const swap = guarded({ isThrowing: false });
  await swap.update();
  assert.equal(swap.applications(), 1);
  assert.deepEqual(swap.results, [{ kind: SwapResultKind.APPLIED }]);
});

test("a swap whose import throws keeps the old code and reports failed with the reason", async () => {
  const swap = guarded({ isThrowing: true });
  await swap.update();
  assert.equal(swap.applications(), 0);
  assert.deepEqual(swap.results, [{
    kind: SwapResultKind.FAILED,
    reason: "does not compile"
  }]);
});
