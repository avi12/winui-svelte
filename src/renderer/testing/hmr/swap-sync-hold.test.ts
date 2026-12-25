import { isSyncHeld } from "#src/renderer/host/core/sync-hold.js";
import { hotComponents, swapVersion } from "#src/renderer/testing/hmr/hot-components.js";
import { probeRenderer } from "#src/renderer/testing/tree-probe.js";
import { registerSvelte } from "#src/vite/runtime/loader.js";
import assert from "node:assert/strict";
import { after, test } from "node:test";
import type { Component } from "svelte";
import { z } from "zod";

// A save of a component that keeps its state holds the native syncs while the
// new version mounts, and lets them go when the swap ends, not only at the
// microtask that backs the end up.

process.env["NODE_ENV"] = "development";
registerSvelte({ isKeepingState: true });
const { flushSync } = await import("svelte");
const SVELTE_INTERNALS = "svelte/internal/client";
const { HMR: hmrSymbol } = z.object({ HMR: z.symbol() }).parse(await import(SVELTE_INTERNALS));
const { mountOnTree } = await import("#src/renderer/tree/document.js");
const hot = hotComponents();
after(() => hot.remove());

const SOURCE = `<script>
let { probe } = $props();
let count = $state(0);
probe();
</script>
<fake-text-block>{count}</fake-text-block>`;

test("a save holds the syncs while the new version mounts and releases them as the swap ends", async () => {
  const first = await hot.load({
    name: "Held.svelte",
    source: SOURCE
  });
  const second = await hot.load({
    name: "Held.svelte",
    source: SOURCE.replace("{count}", "{count} saved")
  });
  const seen: boolean[] = [];
  mountOnTree({
    component: first as Component<Record<string, unknown>>,
    props: {
      probe: () => seen.push(isSyncHeld())
    },
    renderer: probeRenderer,
    target: probeRenderer.createFragment()
  });
  flushSync();
  assert.deepEqual(seen, [false], "a first mount holds nothing");

  swapVersion({
    mounted: first,
    next: second,
    hmrSymbol
  });
  flushSync();
  assert.deepEqual(seen, [false, true], "the new version mounted with the syncs held");
  assert.equal(isSyncHeld(), false, "the swap's end released them before any microtask");
  await Promise.resolve();
  assert.equal(isSyncHeld(), false);
});
