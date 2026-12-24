import { computeDeclarations, resolveBuiltVariable } from "#src/css/translate/engine/cascade.js";
import { buildTimeGroups } from "#src/css/translate/engine/lazy-groups.js";
import { lower, resources } from "#src/css/translate/properties/test-support/fixtures.js";
import { lowerDeclarations } from "#src/css/translate/properties.js";
import { translateStyleSheet } from "#src/css/translate/translate.js";
import assert from "node:assert/strict";
import { test } from "node:test";
import { createAnchorRegistry } from "./anchor-registry.ts";
import { anchorWordOf } from "./anchor-expression.ts";
import { readBox } from "./anchored-box.ts";
import { placeBox } from "./anchored-geometry.ts";
import type { Rectangle } from "./anchored-geometry.ts";
import { anchoredPin } from "./anchored-lifecycle.ts";
import type { PlacedProperty } from "./anchored-lifecycle.ts";
import { positionArea } from "./position-area.ts";

const CANVAS: Rectangle = {
  x: 0,
  y: 0,
  width: 400,
  height: 300
};
const ANCHOR: Rectangle = {
  x: 100,
  y: 50,
  width: 80,
  height: 20
};
const LOW_ANCHOR: Rectangle = {
  ...ANCHOR,
  y: 270
};
const DESIRED = {
  width: 60,
  height: 40
};
const ABSOLUTE = "position: absolute; position-anchor: --a;";

// The box a rule places, through the build and back, as a window reads it.
function boxOf({ declarations, extra = "" }: {
  declarations: string;
  extra?: string;
}) {
  const { sheet, diagnostics } = translateStyleSheet({
    file: "t.svelte",
    css: `.t { ${declarations} }\n${extra}`,
    resources
  });
  assert.deepEqual(diagnostics.map(({ message }) => message), []);
  const { writes } = lowerDeclarations({
    computed: computeDeclarations({
      matched: sheet.rules.slice(0, 1),
      inline: []
    }),
    options: {
      elementType: "border",
      resolveVariable: resolveBuiltVariable,
      hasStyle: () => true,
      report: ({ message }) => assert.fail(message)
    },
    extraGroups: buildTimeGroups()
  });
  const value = writes.find(({ target }) => target === "anchored")?.value;
  assert.ok(value !== undefined, declarations);
  return readBox(value);
}

function place({ declarations, extra = "", anchor = ANCHOR, container = CANVAS }: {
  declarations: string;
  extra?: string;
  anchor?: Rectangle;
  container?: Rectangle;
}) {
  const found = placeBox({
    box: boxOf({
      declarations: `${ABSOLUTE} ${declarations}`,
      extra
    }),
    surroundings: {
      container,
      desired: DESIRED,
      anchorOf: name => name === "--a" ? anchor : null
    }
  });
  assert.ok(found !== null);
  return [found.horizontal.position, found.vertical.position];
}

test("an anchored length becomes one word: its px, and what each anchor adds", () => {
  assert.equal(
    anchorWordOf({
      property: "top",
      value: "anchor(--menu bottom)"
    }), "anchor;0;--menu|e|1|1|"
  );
  assert.equal(
    anchorWordOf({
      property: "bottom",
      value: "calc(anchor(outside, 4px) + 2 * 3px)"
    }), "anchor;6;|e|0|1|4"
  );
  assert.equal(
    anchorWordOf({
      property: "width",
      value: "calc((anchor-size(--menu) - 10px) / 2)"
    }), "anchor;-5;--menu|w|0|0.5|"
  );
});

test("a side of the wrong axis, a place that is a size and a sum nobody can read are errors", () => {
  const cases = [
    ["top: anchor(left)", /anchor\(\) takes top, bottom, start/u],
    ["width: anchor(right)", /anchor\(\) is a place/u],
    ["top: calc(anchor(top) * 1px)", /multiplies and divides a length by a plain number/u],
    ["left: anchor-size(depth)", /anchor-size\(\) takes width, height/u],
    ["padding-left: anchor-size(width)", /padding-left: anchor\(\) and anchor-size\(\) have no WinUI meaning here/u]
  ] as const;
  for (const [declarations, pattern] of cases) {
    assert.match(
      lower({
        elementType: null,
        declarations: `position: absolute; ${declarations}`
      }).errors.join(), pattern
    );
  }
});

test("position-area is the lines around its cells", () => {
  assert.equal(positionArea("bottom"), "2 3 0 3");
  assert.equal(positionArea("top span-right"), "0 1 1 3");
  assert.equal(positionArea("right center"), "1 2 2 3");
  assert.equal(positionArea("block-end span-inline-start"), "2 3 0 2");
  assert.equal(positionArea("center"), "1 2 1 2");
  assert.equal(positionArea("end"), "2 3 2 3");
  assert.equal(positionArea("top bottom"), null);
  assert.equal(positionArea("beside"), null);
});

test("an inset holds an edge of the anchor", () => {
  assert.deepEqual(place({ declarations: "top: calc(anchor(bottom) + 8px); left: anchor(left);" }), [100, 78]);
  assert.deepEqual(place({ declarations: "bottom: anchor(top); right: anchor(right);" }), [120, 10]);
  assert.deepEqual(place({ declarations: "top: anchor(--none bottom, 12px); left: anchor(--none left);" }), [0, 12]);
});

test("a box in a cell of position-area leans on its anchor, its margins between them", () => {
  assert.deepEqual(place({ declarations: "position-area: bottom;" }), [110, 70]);
  assert.deepEqual(place({ declarations: "position-area: top; margin: 0 0 6px;" }), [110, 4]);
  assert.deepEqual(place({ declarations: "position-area: right center;" }), [180, 40]);
  assert.deepEqual(place({ declarations: "position-area: bottom span-right;" }), [100, 70]);
  assert.deepEqual(place({ declarations: "position-area: bottom; justify-self: start;" }), [0, 70]);
});

test("anchor-center lines a box up with its anchor, and keeps it in the canvas", () => {
  assert.deepEqual(place({ declarations: "top: anchor(bottom); justify-self: anchor-center;" }), [110, 70]);
  assert.deepEqual(
    place({
      declarations: "top: anchor(bottom); justify-self: anchor-center;",
      anchor: {
        ...ANCHOR,
        x: 0,
        width: 10
      }
    }), [0, 70]
  );
});

test("anchor-size() is the anchor's own width or height", () => {
  const box = boxOf({ declarations: `${ABSOLUTE} top: anchor(bottom); width: anchor-size(width); min-height: calc(anchor-size(height) * 2)` });
  const found = placeBox({
    box,
    surroundings: {
      container: CANVAS,
      desired: DESIRED,
      anchorOf: () => ANCHOR
    }
  });
  assert.equal(found?.horizontal.size, 80);
  assert.equal(found?.vertical.size, null);
  assert.equal(found?.vertical.min, 40);
});

test("a box that does not fit turns around, margins and edges with it", () => {
  assert.deepEqual(
    place({
      declarations: "position-area: bottom; margin-top: 6px; position-try-fallbacks: flip-block;",
      anchor: LOW_ANCHOR
    }), [110, 224]
  );
  assert.deepEqual(
    place({
      declarations: "top: calc(anchor(bottom) + 6px); left: anchor(left); position-try-fallbacks: flip-block;",
      anchor: LOW_ANCHOR
    }), [100, 224]
  );
  assert.deepEqual(
    place({
      declarations: "position-area: bottom span-right; position-try-fallbacks: flip-start;",
      anchor: {
        ...ANCHOR,
        y: 250
      }
    }), [180, 250]
  );
});

test("the first place that fits is taken, and the box's own when none does", () => {
  const declarations = "position-area: bottom; position-try: flip-inline, --beside, top;";
  const extra = "@position-try --beside { position-area: right; margin-left: 4px }";
  assert.deepEqual(
    place({
      declarations,
      extra,
      anchor: LOW_ANCHOR
    }), [184, 260]
  );
  const small = {
    ...CANVAS,
    height: 30
  };
  assert.deepEqual(
    place({
      declarations: "position-area: bottom; position-try-fallbacks: flip-block;",
      container: small,
      anchor: {
        ...ANCHOR,
        y: 5
      }
    }), [110, 25]
  );
});

test("position-try-order puts the roomiest place first", () => {
  assert.deepEqual(place({ declarations: "position-area: top; position-try: most-height bottom;" }), [110, 70]);
});

test("a @position-try nobody wrote, or that sets something else, is an error", () => {
  function errorsOf(css: string) {
    return translateStyleSheet({
      file: "t.svelte",
      css,
      resources
    }).diagnostics.map(({ message }) => message).join();
  }
  assert.match(errorsOf(".t { position-try-fallbacks: --gone }"), /no @position-try --gone is in this <style>/u);
  assert.match(errorsOf(".t { position-try-fallbacks: --x } @position-try --x { color: red }"), /color: has no meaning in @position-try/u);
});

// A tree of plain objects: each knows what it is in.
interface Node {
  readonly name: string;
  readonly parent: Node | null;
}

function* ancestorsOf(node: object) {
  let current: Node | null = isNode(node) ? node : null;
  while (current !== null) {
    yield current;

    current = current.parent;
  }
}

function isNode(value: object): value is Node {
  return "name" in value && "parent" in value;
}

function node({ name, parent = null }: {
  name: string;
  parent?: Node | null;
}) {
  return {
    name,
    parent
  } satisfies Node;
}

test("a name is the last anchor that has it, within the scope that keeps it", () => {
  const registry = createAnchorRegistry({
    identityOf: element => element,
    ancestorsOf
  });
  const root = node({ name: "root" });
  const rows = ["first", "second"].map(name => node({
    name,
    parent: root
  }));
  const anchors = rows.map(parent => node({
    name: "anchor",
    parent
  }));
  const [first, second] = rows;
  assert.ok(first !== undefined && second !== undefined);
  let count = 0;
  registry.watch(() => {
    count++;
  });
  for (const element of anchors) {
    registry.addAnchor({
      element,
      names: ["--a"]
    });
  }

  const tip = node({
    name: "tip",
    parent: first
  });
  assert.equal(
    registry.find({
    element: tip,
    name: "--a"
  }), anchors[1]
  );
  const release = registry.addScope({
    element: first,
    names: ["--a"]
  });
  assert.equal(
    registry.find({
    element: tip,
    name: "--a"
  }), anchors[0]
  );
  assert.equal(
    registry.find({
    element: root,
    name: "--a"
  }), anchors[1]
  );
  release();
  assert.equal(count, 4);
  assert.equal(
    registry.find({
    element: tip,
    name: "--b"
  }), null
  );
});

test("a placed element is written only what changed, hidden with its anchor, and given everything back", () => {
  const log: string[] = [];
  let anchor = ANCHOR;
  let isVisible = true;
  const pin = anchoredPin({
    box: boxOf({ declarations: `${ABSOLUTE} position-area: bottom; margin: 5px` }),
    surface: {
      container: () => CANVAS,
      measure: () => ({
        desired: DESIRED,
        margin: {
          left: 5,
          top: 5
        }
      }),
      anchor: () => ({
        rectangle: anchor,
        isVisible
      }),
      write: ({ property, value }) => log.push(`${property}=${value}`),
      clear: (property: PlacedProperty) => log.push(`clear ${property}`),
      setHidden: isHidden => log.push(`hidden=${isHidden}`),
      onAnchorsMoved: () => () => log.push("stop"),
      release: () => log.push("release")
    }
  });
  assert.deepEqual(log.splice(0), ["left=105", "top=70"]);
  pin.refresh();
  assert.deepEqual(log.splice(0), []);
  anchor = {
    ...ANCHOR,
    y: 60
  };
  isVisible = false;
  pin.refresh();
  assert.deepEqual(log.splice(0), ["top=80", "hidden=true"]);
  pin.release();
  assert.deepEqual(log, ["stop", "clear left", "clear top", "hidden=false", "release"]);
});
