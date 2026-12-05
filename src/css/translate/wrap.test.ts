import { lowerDeclarations } from "./properties.ts";
import { expandDeclaration } from "./shorthands.ts";
import type { Declaration } from "./types.ts";
import { flow } from "./wrap-geometry.ts";
import { wrapChildren } from "./wrap-layout.ts";
import type { WrapContainer } from "./wrap-layout.ts";
import { wrapGroups } from "./wrap-properties.ts";
import { readWrap, WrapDirection } from "./wrap-write.ts";
import type { LowerOptions } from "#src/css/parse/reader.js";
import assert from "node:assert/strict";
import { test } from "node:test";

test("items wrap at the available length, lines as tall as their tallest item", () => {
  const result = flow({
    available: 100,
    sizes: [[40, 10], [50, 20], [0, 0], [30, 10]].map(([main = 0, cross = 0]) => ({
      main,
      cross
    })),
    gaps: {
      main: 10,
      cross: 5
    }
  });
  assert.deepEqual(result.positions.map(({ main, cross }) => [main, cross]), [[0, 0], [50, 0], [100, 0], [0, 25]]);
  assert.equal(result.extent, 35);
});

function declaration([property, value]: [string, string]) {
  return {
    property,
    value,
    isImportant: false,
    at: {
      line: 1,
      column: 1
    }
  } satisfies Declaration;
}

function options({ elementType, errors }: {
  elementType: string;
  errors: string[];
}) {
  return {
    elementType,
    resolveVariable: () => assert.fail("no variable"),
    hasStyle: () => false,
    report({ message }) {
      errors.push(message);
    }
  } satisfies LowerOptions;
}

function lower({ elementType, css }: {
  elementType: string;
  css: [string, string][];
}) {
  const errors: string[] = [];
  const style = lowerDeclarations({
    computed: new Map(css.map(entry => [entry[0], declaration(entry)])),
    options: options({
      elementType,
      errors
    }),
    extraGroups: wrapGroups()
  });
  return {
    errors,
    style
  };
}

test("a wrapping canvas takes display, direction and gaps without setters", () => {
  const { errors, style } = lower({
    elementType: "canvas",
    css: [["display", "flex"], ["flex-wrap", "wrap"], ["flex-direction", "column"], ["row-gap", "4px"]]
  });
  assert.deepEqual(errors, []);
  assert.deepEqual(style.setters, []);
  assert.deepEqual(readWrap(style.writes[0]?.value ?? ""), {
    direction: WrapDirection.COLUMN,
    rowGap: 4,
    columnGap: 0
  });
});

test("other panels and wrap-reverse stay errors", () => {
  for (const [elementType, value] of [["stack-panel", "wrap"], ["grid", "wrap"], ["canvas", "wrap-reverse"]] as const) {
    const { errors } = lower({
      elementType,
      css: [["flex-wrap", value]]
    });
    assert.equal(errors.length, 1);
  }
});

test("flex-flow keeps its wrap", () => {
  const longhands = expandDeclaration({
    declaration: declaration(["flex-flow", "wrap column"]),
    options: options({
      elementType: "canvas",
      errors: []
    }),
    extra: wrapGroups()[0]?.shorthands ?? new Map()
  });
  assert.deepEqual(longhands.map(({ value }) => value), ["column", "wrap"]);
});

interface FakeChild {
  x?: number;
  y?: number;
}

test("a pass writes only differences, clears departed children and undoes every write", () => {
  const children: FakeChild[] = [{}, {}];
  const canvas = {
    writes: 0,
    height: null as number | null
  };
  const container: WrapContainer<FakeChild> = {
    available: () => 50,
    children: () => [...children],
    contains: child => children.includes(child),
    size: () => ({
      width: 30,
      height: 10
    }),
    position: ({ child, axis }) => child[axis] ?? 0,
    place({ child, axis, value }) {
      child[axis] = value;
      canvas.writes++;
    },
    clear(child) {
      delete child.x;
      delete child.y;
    },
    release() {},
    isExtentAuthored: () => false,
    setExtent(value) {
      canvas.height = value;
    },
    clearExtent() {
      canvas.height = null;
    }
  };
  const wrapping = wrapChildren({
    container,
    wrap: {
      direction: WrapDirection.ROW,
      rowGap: 2,
      columnGap: 0
    }
  });
  wrapping.refresh();
  wrapping.refresh();
  assert.equal(canvas.writes, 1);
  assert.equal(canvas.height, 22);

  const [first, second] = children;
  assert.deepEqual(second, { y: 12 });
  children.pop();
  wrapping.refresh();
  assert.deepEqual(second, {});
  assert.equal(canvas.height, 10);

  wrapping.release();
  assert.deepEqual(first, {});
  assert.equal(canvas.height, null);
});
