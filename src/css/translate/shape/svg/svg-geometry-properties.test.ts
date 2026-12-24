import { lower } from "#src/css/translate/properties/test-support/fixtures.js";
import { svgGeometryGroups } from "./svg-geometry-properties.ts";
import type { PathHost } from "./svg-geometry-properties.ts";
import type { WriteSeam } from "#src/css/translate/engine/property-kit.js";
import assert from "node:assert/strict";
import { test } from "node:test";

const rows: [string, string, string, string[][]][] = [
  ["a circle's radius is half of its size, and its center half of it further than its corner", "ellipse", "cx: 50px; cy: 40px; r: 10px", [
    ["Width", "20"],
    ["Height", "20"],
    ["Canvas.Left", "40"],
    ["Canvas.Top", "30"]
  ]],
  ["an ellipse has two radii", "ellipse", "cx: 50px; rx: 20px; ry: 5px", [
    ["Width", "40"],
    ["Height", "10"],
    ["Canvas.Left", "30"]
  ]],
  ["one radius alone is both", "ellipse", "rx: 20px; ry: auto", [
    ["Width", "40"],
    ["Height", "40"]
  ]],
  ["a center uses the size CSS gives", "ellipse", "width: 30px; cx: 50px", [
    ["Width", "30"],
    ["Canvas.Left", "35"]
  ]],
  ["a rectangle's corners and place", "rectangle", "x: 4px; y: 6px; rx: 6px; ry: 3px", [
    ["RadiusX", "6"],
    ["RadiusY", "3"],
    ["Canvas.Left", "4"],
    ["Canvas.Top", "6"]
  ]],
  ["a rectangle's one radius is both", "rectangle", "rx: 6px", [
    ["RadiusX", "6"],
    ["RadiusY", "6"]
  ]],
  ["a polygon has the fill rule", "polygon", "fill-rule: evenodd", [["FillRule", "EvenOdd"]]],
  ["fill-rule nonzero", "polyline", "fill-rule: nonzero", [["FillRule", "Nonzero"]]]
];

for (const [name, elementType, declarations, expected] of rows) {
  test(name, () => {
    const result = lower({
      elementType,
      declarations
    });
    assert.deepEqual(result.errors, []);
    assert.deepEqual(new Map(result.setters), new Map(expected.map(([property = "", value = ""]) => [property, value])));
  });
}

test("d is the data of a path, with the rule XAML's data says in front", () => {
  const data = "M0 0L10 10";
  assert.deepEqual(
    lower({
    elementType: "path",
    declarations: `d: path("${data}")`
  }).writes, [["path-data", `F1 ${data}`]]
  );
  assert.deepEqual(
    lower({
    elementType: "path",
    declarations: `d: path("${data}"); fill-rule: evenodd`
  }).writes, [["path-data", `F0 ${data}`]]
  );
  assert.deepEqual(
    lower({
    elementType: "path",
    declarations: "d: none"
  }).writes, [["path-data", ""]]
  );
});

test("a path without d keeps the rule on the geometry it has", () => {
  assert.deepEqual(
    lower({
    elementType: "path",
    declarations: "fill-rule: nonzero"
  }).writes, [["path-fill-rule", "Nonzero"]]
  );
});

const failures: [string, string, RegExp][] = [
  ["fill-rule: odd", "polygon", /one of nonzero, evenodd/u],
  ["r: 10px", "rectangle", /goes on an <ellipse>/u],
  ["cx: 10%", "ellipse", /a length in px/u],
  ["d: circle(4px)", "path", /expected none or path\(\)/u],
  ["d: path(M0 0)", "path", /in quotes/u]
];

for (const [declarations, elementType, pattern] of failures) {
  test(`${declarations} on <${elementType}> is an error`, () => {
    assert.match(
      lower({
      elementType,
      declarations
    }).errors.join("\n"), pattern
    );
  });
}

test("a center with no radius to place it by says so", () => {
  assert.match(
    lower({
    elementType: "ellipse",
    declarations: "cy: 10px"
  }).warnings.join(), /the center needs r, ry or height/u
  );
});

test("the writes reach the host, and what they return undoes them", () => {
  const calls: unknown[] = [];
  const host = {
    setData({ data }) {
      calls.push(data);
      return () => calls.push("data off");
    },
    keepFillRule({ isNonzero }) {
      calls.push(isNonzero);
      return () => calls.push("rule off");
    }
  } satisfies PathHost;
  const writes = new Map(svgGeometryGroups(host).flatMap(group => "writes" in group ? Object.entries(group.writes) : []));
  for (const [target, value] of [["path-data", "F1 M0 0"], ["path-fill-rule", "EvenOdd"]] as const) {
    writes.get(target)?.({
      control: {},
      value,
      native: {} as unknown as WriteSeam,
      refreshText() {}
    })?.();
  }

  assert.deepEqual(calls, ["F1 M0 0", "data off", false, "rule off"]);
});
