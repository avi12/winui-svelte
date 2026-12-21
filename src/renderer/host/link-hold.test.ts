import { registerControls } from "./host.ts";
import { registerSvelte } from "#src/vite/runtime/loader.js";
import { FakePanel } from "#src/renderer/testing/fake-controls.js";
import { fakeControls } from "#src/renderer/testing/fake-controls.js";
import assert from "node:assert/strict";
import { test } from "node:test";

// A generated component's control goes in its parent only once the component
// has linked it (core/link-hold.ts): WinUI applies a control's template once it
// is in the window, and a prop written after that plays the visual state's
// transition.

registerControls(fakeControls);
registerSvelte();

const { mountControl } = await import("./mount.svelte.ts");
const { default: LinkedFixture } = await import("#src/renderer/testing/rendering/Linked.fixture.svelte");

interface Seen {
  moment: string;
  isPlaced: boolean;
  isOn: boolean;
}

const LINKED_IN_ORDER: readonly Seen[] = [
  {
    moment: "link",
    isPlaced: false,
    isOn: false
  },
  {
    moment: "app",
    isPlaced: true,
    isOn: true
  }
];

test("a control is linked before it is in its parent, and the app's attachments get it linked and placed", () => {
  const seen: Seen[] = [];
  const mounted = mountControl({
    component: LinkedFixture,
    props: {
      record(next: Seen) {
        seen.push(next);
      },
      isShown: false
    }
  });
  try {
    assert.deepEqual(seen, LINKED_IN_ORDER, "at mount");
    const panel: object = mounted.root;
    assert.ok(panel instanceof FakePanel);
    assert.equal(panel.children.items.length, 1, "the linked toggle is placed");

    seen.length = 0;
    mounted.set({ isShown: true });
    assert.deepEqual(seen, LINKED_IN_ORDER, "in a block opened later");
    assert.equal(panel.children.items.length, 2, "both toggles are placed");
  } finally {
    mounted.unmount();
  }
});
