import { registerControls } from "./host.ts";
import { fakeControls, FakePanel } from "#src/renderer/testing/fake-controls.js";
import { registerSvelte } from "#src/vite/runtime/loader.js";
import assert from "node:assert/strict";
import { test } from "node:test";

// Showing and hiding a block many times leaves nothing behind: the control
// tree returns to its size.

registerControls(fakeControls);
registerSvelte();
const { mountControl } = await import("./mount.svelte.ts");
const { runTeardown } = await import("#src/window/host/teardown.js");
const { default: Labeled } = await import("#src/renderer/testing/stores/Labeled.fixture.svelte");

const CYCLES = 200;

interface Props {
  isLabelShown: boolean;
}

test("toggling a block many times does not grow the control tree", () => {
  const mounted = mountControl<Props>({
    component: Labeled,
    props: {
      isLabelShown: true
    }
  });
  const root: object = mounted.root;
  assert.ok(root instanceof FakePanel);
  const sizeShown = root.children.items.length;
  for (let i = 0; i < CYCLES; i++) {
    mounted.set({ isLabelShown: false });
    mounted.set({ isLabelShown: true });
  }

  assert.equal(root.children.items.length, sizeShown);
  mounted.unmount();
});

test("unmounting after the application's teardown ends the component only once", context => {
  const warn = context.mock.method(console, "warn");
  const mounted = mountControl<Props>({
    component: Labeled,
    props: {
      isLabelShown: true
    }
  });
  runTeardown();
  mounted.unmount();
  mounted.unmount();
  assert.equal(warn.mock.callCount(), 0);
});
