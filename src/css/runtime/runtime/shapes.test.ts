import { shapeGroups } from "#src/css/translate/shape/svg/shape-properties.js";
import { installCssRuntime, registerPropertyGroups, registerStyleSheet } from "#src/css/runtime/runtime.js";
import { control, fakeNative, sheet, styledFakeElement } from "#src/css/runtime/runtime/test-support/fixtures.js";
import assert from "node:assert/strict";
import { test } from "node:test";

// Of the shapes that share a Style, WinUI gave the dash list in it to the first
// one only, and drew the rest with a solid line.

installCssRuntime(fakeNative);

test("each shape of a class gets a dash list of its own, and loses it with the class", () => {
  registerPropertyGroups(shapeGroups(lengths => [...lengths]));
  registerStyleSheet(
    sheet({
      id: "dashes.svelte",
      css: ".dots { stroke-width: 2px; stroke-dasharray: 2px 4px }"
    })
  );
  const lines = [control(), control()].map(line => Object.assign(line, { strokeDashArray: [0] }));
  const elements = lines.map(line => styledFakeElement({
    control: line,
    elementType: "line"
  }));
  for (const element of elements) {
    element.setClasses("dots");
  }

  const [first, second] = lines.map(({ strokeDashArray }) => strokeDashArray);
  assert.deepEqual([first, second], [[1, 2], [1, 2]]);
  assert.notEqual(first, second);

  elements[0]?.setClasses("");
  assert.deepEqual(lines.map(({ strokeDashArray }) => strokeDashArray), [[], [1, 2]]);
});
