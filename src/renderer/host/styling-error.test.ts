import { registerControls } from "./host.ts";
import { registerSvelte } from "#src/vite/runtime/loader.js";
import { fakeControls } from "#src/renderer/testing/fake-controls.js";
import assert from "node:assert/strict";
import { test } from "node:test";

registerControls(fakeControls);
registerSvelte();

const { mountControl } = await import("./mount.svelte.ts");
const { default: SpreadFixture } = await import("#src/renderer/testing/rendering/Spread.fixture.svelte");

test("a style that only a spread gives an element names the element and the fix", () => {
  assert.throws(
    () => mountControl({
      component: SpreadFixture,
      props: {
        attributes: {
          [["sty", "le"].join("")]: "padding: 4px"
        }
      }
    }),
    /<fake-panel> from a component that never writes one: write `class` or `style` in that component's file, or call enableElementStyling\(\) from "winui-svelte\/element-styling" yourself/u
  );
});
