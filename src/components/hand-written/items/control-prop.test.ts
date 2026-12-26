import { probeRenderer } from "#src/renderer/testing/tree-probe.js";
import { registerSvelte } from "#src/vite/runtime/loader.js";
import assert from "node:assert/strict";
import { test } from "node:test";

registerSvelte();
const { flushSync, unmount } = await import("svelte");
const { mountOnTree } = await import("#src/renderer/tree/document.js");
const { default: HandControl } = await import("./HandControl.fixture.svelte");

test("a list hands its control to each oncontrol it is given, once the one before let go", async () => {
  const log: string[] = [];
  let change = () => {};
  const mounted = mountOnTree({
    component: HandControl,
    props: {
      log,
      expose(next: () => void) {
        change = next;
      }
    },
    renderer: probeRenderer,
    target: probeRenderer.createFragment()
  });
  flushSync();
  assert.deepEqual(log, ["list 1"]);
  change();
  flushSync();
  assert.deepEqual(log, ["list 1", "end 1", "list 2"]);
  await unmount(mounted);
  assert.deepEqual(log.at(-1), "end 2");
});
