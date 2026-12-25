import { componentSwap } from "#src/dev/component-swap/index.js";
import { outline, probeRenderer } from "#src/renderer/testing/tree-probe.js";
import { registerSvelte } from "#src/vite/runtime/loader.js";
import { HOT_UPDATE_FAILED, patchSvelteRuntime } from "#src/vite/runtime/runtime-patch.js";
import path from "node:path";
import assert from "node:assert/strict";
import { mock, test } from "node:test";
import type { Component } from "svelte";
import { z } from "zod";

// A component's hot update that throws while mounting (a template saved
// before its import) leaves the version on screen in place and reports the
// failure; the next good save swaps as usual. Svelte's own HMR wrapper, read
// with the package's edit (`runtime-patch.ts`), does it.

registerSvelte();
const { flushSync } = await import("svelte");
// Svelte's internal entry carries no types; what the test calls is checked here.
const SVELTE_INTERNALS = "svelte/internal/client";
const internalsSchema = z.object({
  hmr: z.custom<(component: Component) => Component>(value => typeof value === "function"),
  HMR: z.symbol()
});
const { hmr, HMR } = internalsSchema.parse(await import(SVELTE_INTERNALS));
const { mountOnTree } = await import("#src/renderer/tree/document.js");
const { default: One } = await import("./HmrOne.fixture.svelte");
const { default: Broken } = await import("./HmrBroken.fixture.svelte");
const { default: Two } = await import("./HmrTwo.fixture.svelte");

const hmrRecordSchema = z.object({
  update: z.custom<(incoming: Component) => void>(value => typeof value === "function")
});

// What a compiled component's module does on a save: the wrapper on screen
// takes the new version.
function swapIn({ wrapper, next }: {
  wrapper: Component;
  next: Component;
}) {
  hmrRecordSchema.parse(Object.getOwnPropertyDescriptor(wrapper, HMR)?.value).update(hmr(next));
}

test("an hmr.js of a shape the package does not know runs unedited, with a warning", () => {
  const source = "export function hmr(fn) { return fn; }\n";
  const filename = path.join("node_modules", "svelte", "src", "internal", "client", "dev", "hmr.js");
  const patched = patchSvelteRuntime({
    filename,
    source
  });
  assert.equal(patched, source);

  const swapping = patchSvelteRuntime({
    filename,
    source,
    swapModule: "component-swap"
  });
  assert.equal(swapping, source);
});

test("a Svelte runtime of a shape the package does not know swaps without keeping state, and says so once", () => {
  const warnings: string[] = [];
  const emitWarning = mock.method(process, "emitWarning", (warning: string) => warnings.push(warning));
  const runtime = {
    push() {},
    isMarkingItems: false
  };
  assert.equal(componentSwap(runtime), undefined);
  assert.equal(componentSwap(runtime), undefined);
  emitWarning.mock.restore();
  assert.equal(warnings.length, 1);
  assert.match(String(warnings[0]), /starts its state over/u);
});

test("a component that fails to mount on a hot update keeps the one on screen, and the next save applies", async () => {
  const reports: unknown[] = [];
  const hook = Symbol.for(HOT_UPDATE_FAILED);
  Object.assign(globalThis, {
    [hook]: (report: unknown) => reports.push(report)
  });
  try {
    const wrapper = hmr(One);
    const target = probeRenderer.createFragment();
    mountOnTree({
      component: wrapper,
      props: {},
      renderer: probeRenderer,
      target
    });
    flushSync();
    assert.match(outline(target), /"one"/u);

    // Two broken saves in a row: the first version stays on screen.
    for (let i = 0; i < 2; i++) {
      // Each save evaluates the module again: a new component function.
      swapIn({
        wrapper,
        next: (...parameters: Parameters<typeof Broken>) => Broken(...parameters)
      });
      flushSync();
      assert.match(outline(target), /"one"/u);
      assert.doesNotMatch(outline(target), /broken/u);
    }

    await new Promise(resolve => setImmediate(resolve));
    assert.equal(reports.length, 2);
    const [report] = reports;
    assert.ok(report instanceof Error);
    assert.match(report.message, /could not mount/u);
    assert.match(report.message, /HmrBroken\.fixture\.svelte:\d+:\d+/u);

    swapIn({
      wrapper,
      next: Two
    });
    flushSync();
    assert.match(outline(target), /"two"/u);
    assert.doesNotMatch(outline(target), /"one"/u);
  } finally {
    Object.assign(globalThis, {
      [hook]: undefined
    });
  }
});
