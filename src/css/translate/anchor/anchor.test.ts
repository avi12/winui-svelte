import { anchorAxis } from "./anchor-geometry.ts";
import { anchorPin } from "./anchor-lifecycle.ts";
import { anchorGroups } from "./anchor-properties.ts";
import { ANCHOR_TARGET, readAnchor, writeAnchor } from "./anchor-write.ts";
import { computeDeclarations, resolveBuiltVariable } from "#src/css/translate/engine/cascade.js";
import { loadWinuiCatalogue } from "#src/css/translate/engine/catalogue.js";
import { positionGroups } from "#src/css/translate/layout/position-properties.js";
import { lowerDeclarations } from "#src/css/translate/properties.js";
import { keepPinned } from "#src/css/translate/sticky/sticky-lifecycle.js";
import { translateStyleSheet } from "#src/css/translate/translate.js";
import assert from "node:assert/strict";
import { test } from "node:test";

const AXIS = {
  near: null,
  far: 10,
  hasSize: false,
  parentSize: 300,
  desiredSize: 54,
  margin: 4
};
const ANCHOR = {
  top: 5,
  right: 10,
  bottom: null,
  left: 20,
  hasWidth: false,
  hasHeight: false
};

test("a far edge places from the parent's far edge, margins included in the desired size", () => {
  assert.deepEqual(anchorAxis(AXIS), {
    position: 236,
    size: null
  });
});

test("two edges stretch without a size, and the near one wins with it", () => {
  const stretched = anchorAxis({
    ...AXIS,
    near: 20
  });
  const sized = anchorAxis({
    ...AXIS,
    near: 20,
    hasSize: true
  });
  assert.deepEqual(stretched, {
    position: 20,
    size: 266
  });
  assert.deepEqual(sized, {
    position: 20,
    size: null
  });
});

test("an axis without a far edge is left to the style", () => {
  const unanchored = anchorAxis({
    ...AXIS,
    near: 20,
    far: null
  });
  assert.deepEqual(unanchored, {
    position: null,
    size: null
  });
});

// As the runtime lowers a built rule.
function lowered(declarations: string) {
  const [rule] = translateStyleSheet({
    file: "t.svelte",
    css: `.a { ${declarations} }`,
    resources: loadWinuiCatalogue()
  }).sheet.rules;
  assert.ok(rule);
  return lowerDeclarations({
    computed: computeDeclarations({
      matched: [rule],
      inline: []
    }),
    options: {
      elementType: null,
      resolveVariable: resolveBuiltVariable,
      hasStyle: () => true,
      report() {}
    },
    extraGroups: positionGroups()
  });
}

test("right and bottom lower to one anchor write that owns its axes", () => {
  const output = lowered("position: absolute; right: 4px; left: 2px; top: 3px; width: 20px");
  const [write] = output.writes;
  const text = JSON.stringify(output.setters);
  assert.equal(write?.target, ANCHOR_TARGET);
  assert.deepEqual(readAnchor(write.value), {
    top: 3,
    right: 4,
    bottom: null,
    left: 2,
    hasWidth: true,
    hasHeight: false
  });
  assert.ok(text.includes("Canvas.Top"));
  assert.ok(!text.includes("Canvas.Left"));
});

test("without right or bottom nothing is anchored", () => {
  assert.deepEqual(lowered("position: absolute; left: 2px; top: 3px").writes, []);
});

test("the write handler hands the anchor to the host and undoes through it", () => {
  const log: unknown[] = [];
  const [group] = anchorGroups({
    anchor({ anchor }) {
      log.push(anchor);
      return () => log.push("undo");
    }
  });
  const value = writeAnchor(ANCHOR);
  assert.deepEqual(readAnchor(value), ANCHOR);
  const unused = () => assert.fail("the anchor handler uses only the host");
  const undo = group?.writes[ANCHOR_TARGET]({
    control: {},
    value,
    refreshText: unused,
    native: {
      loadDictionary: unused,
      mergeIntoControl: unused,
      setGridDefinitions: unused,
      setComposition: unused,
      setTransition: unused,
      hold: unused,
      assign: unused,
      subscribe: unused,
      read: unused,
      animate: unused
    }
  });
  undo?.();
  assert.deepEqual(log, [ANCHOR, "undo"]);
});

test("an anchored element writes only changes and clears all it wrote", () => {
  const log: string[] = [];
  const size = { width: 300 };
  const handlers = new Set<() => void>();
  function subscribe(handler: () => void) {
    handlers.add(handler);
    return () => {
      handlers.delete(handler);
    };
  }

  const stop = keepPinned({
    isLoaded: () => true,
    onLoaded: subscribe,
    onUnloaded: () => () => {},
    onLayoutUpdated: () => () => {},
    attach: () => anchorPin({
      anchor: ANCHOR,
      surface: {
        measure: () => ({
          parent: {
            width: size.width,
            height: 100
          },
          desired: {
            width: 50,
            height: 20
          },
          margin: {
            width: 0,
            height: 0
          }
        }),
        write: ({ property, value }) => log.push(`${property}=${value}`),
        clear: property => log.push(`clear ${property}`),
        onSizeChanged: subscribe,
        release: () => log.push("release")
      }
    })
  });
  assert.deepEqual(log.splice(0), ["left=20", "width=270"]);
  size.width = 400;
  for (const handler of handlers) {
    handler();
  }

  assert.deepEqual(log.splice(0), ["width=370"]);
  stop();
  assert.deepEqual(log, ["clear left", "clear width", "release"]);
  assert.equal(handlers.size, 0);
});

test("auto margins share the room between two edges when the element has a size", () => {
  const sized = {
    ...AXIS,
    near: 20,
    hasSize: true
  };
  assert.equal(
    anchorAxis({
    ...sized,
    isNearAuto: true,
    isFarAuto: true
  }).position, 128
  );
  assert.equal(
    anchorAxis({
    ...sized,
    isNearAuto: true
  }).position, 236, "one auto margin pushes to the other edge"
  );
  assert.equal(
    anchorAxis({
    ...sized,
    parentSize: 60,
    isNearAuto: true,
    isFarAuto: true
  }).position, 20, "with no room left they are 0"
  );
});

test("the auto margins and the sizes of an absolute element are in its write", () => {
  const anchor = readAnchor(lowered("position: absolute; inset: 0; width: fit-content; margin: auto").writes.find(({ target }) => target === ANCHOR_TARGET)?.value ?? "");
  assert.deepEqual(anchor?.autoMargins, ["top", "right", "bottom", "left"]);
  assert.equal(anchor?.hasWidth, true);
  assert.equal(anchor?.hasHeight, false);
});
