import { isSyncHeld } from "#src/renderer/host/core/sync-hold.js";
import { registerControls } from "#src/renderer/host/host.js";
import { fakeControls } from "#src/renderer/testing/fake-controls.js";
import { registerSvelte } from "#src/vite/runtime/loader.js";
import { HOT_UPDATE_FAILED } from "#src/vite/runtime/runtime-patch.js";
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Component } from "svelte";
import { z } from "zod";

// A component saved while it is on a real window's renderer (stand-in
// controls): a failed save leaves the page as it was, and a good one shows the
// new version. That the swap holds and releases the syncs is proved by
// swap-sync-hold.test.ts, which takes the state-keeping path this one does not.

registerControls(fakeControls);
registerSvelte();
const SVELTE_INTERNALS = "svelte/internal/client";
const internalsSchema = z.object({
  hmr: z.custom<(component: Component) => Component>(value => typeof value === "function"),
  HMR: z.symbol()
});
const { hmr, HMR } = internalsSchema.parse(await import(SVELTE_INTERNALS));
const { flushSync } = await import("svelte");
const { mountControl } = await import("#src/renderer/host/mount.svelte.js");
const { default: One } = await import("./HmrOne.fixture.svelte");
const { default: Broken } = await import("./HmrBroken.fixture.svelte");
const { default: Two } = await import("./HmrTwo.fixture.svelte");

const hmrRecordSchema = z.object({
  update: z.custom<(incoming: Component) => void>(value => typeof value === "function")
});

function textOf(control: object) {
  return Object.getOwnPropertyDescriptor(control, "text")?.value;
}

function swapIn({ wrapper, next }: {
  wrapper: Component;
  next: Component;
}) {
  hmrRecordSchema.parse(Object.getOwnPropertyDescriptor(wrapper, HMR)?.value).update(hmr(next));
}

test("a save that throws leaves the page as it was, and the next one that mounts shows its version", async () => {
  const hook = Symbol.for(HOT_UPDATE_FAILED);
  const reports: unknown[] = [];
  Object.assign(globalThis, {
    [hook]: (report: unknown) => reports.push(report)
  });
  try {
    const wrapper = hmr(One);
    const mounted = mountControl({
      component: wrapper,
      props: {}
    });
    const first = mounted.root;
    assert.equal(textOf(first), "one");

    swapIn({
      wrapper,
      next: (...parameters: Parameters<typeof Broken>) => Broken(...parameters)
    });
    flushSync();
    assert.equal(isSyncHeld(), false, "a failed save lets the syncs go");
    assert.equal(mounted.root, first, "the control on screen is the one before");
    assert.equal(textOf(first), "one");

    swapIn({
      wrapper,
      next: Two
    });
    flushSync();
    assert.equal(isSyncHeld(), false, "a save that mounted lets the syncs go");
    const { root } = mounted;
    assert.notEqual(root, first);
    assert.equal(textOf(root), "two");
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(reports.length, 1);
    mounted.unmount();
  } finally {
    Object.assign(globalThis, {
      [hook]: undefined
    });
  }
});
