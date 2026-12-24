import { parseClipPath, readClipShape, resolveClipShape } from "./clip-shapes.ts";
import assert from "node:assert/strict";
import { test } from "node:test";

const SIZE = {
  width: 200,
  height: 100
};

function shapeOf(text: string) {
  const result = parseClipPath(text);
  assert.ok(result.isValid, text);
  assert.ok(result.shape !== null, text);
  return result.shape;
}

function boxOf(text: string) {
  const resolved = resolveClipShape({
    shape: shapeOf(text),
    ...SIZE
  });
  assert.ok(resolved.kind === "rounded", text);
  return resolved;
}

function commandsOf(resolved: ReturnType<typeof resolveClipShape>) {
  return resolved.kind === "path" ? resolved.commands : [];
}

// The coordinates of the commands to the nearest hundredth.
function rounded(commands: ReturnType<typeof commandsOf>) {
  return commands.map(command => Object.fromEntries(
    Object.entries(command).map(([key, value]) => [key, typeof value === "number" ? Math.round(value * 100) / 100 + 0 : value])
  ));
}

test("none clips nothing", () => {
  assert.deepEqual(parseClipPath("none"), {
    isValid: true,
    shape: null
  });
});

test("a circle takes a radius and a position, and defaults to the closest side at the center", () => {
  assert.deepEqual(
    resolveClipShape({
      shape: shapeOf("circle(40px at 25% 50%)"),
      ...SIZE
    }), {
      kind: "ellipse",
      x: 50,
      y: 50,
      radiusX: 40,
      radiusY: 40
    }
  );
  assert.deepEqual(
    resolveClipShape({
      shape: shapeOf("circle()"),
      ...SIZE
    }), {
      kind: "ellipse",
      x: 100,
      y: 50,
      radiusX: 50,
      radiusY: 50
    }
  );
  assert.equal(
    resolveClipShape({
      shape: shapeOf("circle(farthest-side at left top)"),
      ...SIZE
    }).kind, "ellipse"
  );
});

test("a circle's percentage is of the root of the mean of the squares of the sides", () => {
  const resolved = resolveClipShape({
    shape: shapeOf("circle(50%)"),
    width: 100,
    height: 100
  });
  assert.equal(resolved.kind === "ellipse" ? resolved.radiusX : 0, 50);
});

test("an ellipse takes two radii in percent of each side", () => {
  assert.deepEqual(
    resolveClipShape({
      shape: shapeOf("ellipse(50% 25% at 50% 50%)"),
      ...SIZE
    }), {
      kind: "ellipse",
      x: 100,
      y: 50,
      radiusX: 100,
      radiusY: 25
    }
  );
});

test("a polygon takes a fill rule and points", () => {
  assert.deepEqual(
    resolveClipShape({
      shape: shapeOf("polygon(evenodd, 50% 0, 100% 100%, 0 100%)"),
      ...SIZE
    }), {
      kind: "polygon",
      rule: "evenodd",
      points: [
        {
          x: 100,
          y: 0
        },
        {
          x: 200,
          y: 100
        },
        {
          x: 0,
          y: 100
        }
      ]
    }
  );
});

test("a path keeps its data, parsed when resolved", () => {
  const resolved = resolveClipShape({
    shape: shapeOf("path('M 0 0 L 10 0 L 10 10 Z')"),
    ...SIZE
  });
  assert.equal(resolved.kind === "path" ? resolved.commands.length : 0, 4);
});

test("an inset takes its sides and corner radii", () => {
  assert.deepEqual(
    resolveClipShape({
      shape: shapeOf("inset(10px 20px round 5px 10px / 2px)"),
      ...SIZE
    }), {
      kind: "rounded",
      x: 20,
      y: 10,
      width: 160,
      height: 80,
      radii: [
        {
          x: 5,
          y: 2
        },
        {
          x: 10,
          y: 2
        },
        {
          x: 5,
          y: 2
        },
        {
          x: 10,
          y: 2
        }
      ]
    }
  );
});

test("a geometry box says what the shape is measured in, before or after it, and SVG's boxes are CSS's", () => {
  assert.equal(shapeOf("circle(10px) border-box").box, undefined, "the border box is what a shape has without one");
  assert.equal(shapeOf("circle(10px) padding-box").box, "padding-box");
  assert.equal(shapeOf("content-box circle(10px)").box, "content-box");
  assert.equal(shapeOf("circle(10px) fill-box").box, "content-box");
  assert.equal(shapeOf("circle(10px) view-box").box, undefined);
});

test("a geometry box alone is the box with its own corners, made to fit it", () => {
  assert.deepEqual(shapeOf("margin-box"), {
    kind: "box",
    box: "margin-box"
  });
  assert.deepEqual(shapeOf("stroke-box"), { kind: "box" });
  const resolved = resolveClipShape({
    shape: shapeOf("border-box"),
    ...SIZE,
    radii: Array.from({ length: 4 }, () => ({
      x: 100,
      y: 100
    }))
  });
  assert.deepEqual(resolved.kind === "rounded" ? resolved.radii[0] : null, {
    x: 50,
    y: 50
  });
});

test("radii too large for the box shrink by one factor, as CSS's do", () => {
  const resolved = resolveClipShape({
    shape: shapeOf("inset(0 round 999px)"),
    ...SIZE
  });
  assert.deepEqual(
    resolved.kind === "rounded" ? resolved.radii : [], Array.from({ length: 4 }, () => ({
    x: 50,
    y: 50
  }))
  );
});

test("rect() says its edges from the top left, and auto is the box's own edge", () => {
  const { kind, x, y, width, height } = boxOf("rect(10px 150px 90% 20px)");
  assert.deepEqual([kind, x, y, width, height], ["rounded", 20, 10, 130, 80]);
  const automatic = boxOf("rect(auto 150px auto auto)");
  assert.deepEqual([automatic.x, automatic.y, automatic.width, automatic.height], [0, 0, 150, 100]);
});

test("xywh() says a corner and a size, with round corners", () => {
  const resolved = boxOf("xywh(10px 20% 50% 30px round 4px)");
  assert.deepEqual([resolved.x, resolved.y, resolved.width, resolved.height], [10, 20, 100, 30]);
  assert.deepEqual(resolved.radii[0], {
    x: 4,
    y: 4
  });
});

test("a length may be a calc() of percentages and px, and a position a distance from any side", () => {
  const inset = boxOf("inset(calc(50% - 10px) calc(100% / 4) 0 calc(2 * 5px + 5%))");
  assert.deepEqual([inset.x, inset.y, inset.width, inset.height], [20, 40, 130, 60]);
  const circle = resolveClipShape({
    shape: shapeOf("circle(10px at right 20px bottom 10%)"),
    ...SIZE
  });
  assert.deepEqual(circle.kind === "ellipse" ? [circle.x, circle.y] : [], [180, 90]);
});

test("a polygon with round corners is a path whose arcs touch both sides", () => {
  const resolved = resolveClipShape({
    shape: shapeOf("polygon(evenodd round 10px, 0 0, 100% 0, 100% 100%, 0 100%)"),
    ...SIZE
  });
  assert.equal(resolved.kind === "path" ? resolved.rule : "", "evenodd");
  assert.deepEqual(rounded(commandsOf(resolved)).slice(0, 4), [
    {
      kind: "move",
      x: 0,
      y: 10
    },
    {
      kind: "arc",
      radiusX: 10,
      radiusY: 10,
      rotation: 0,
      isLarge: false,
      isSweep: true,
      x: 10,
      y: 0
    },
    {
      kind: "line",
      x: 190,
      y: 0
    },
    {
      kind: "arc",
      radiusX: 10,
      radiusY: 10,
      rotation: 0,
      isLarge: false,
      isSweep: true,
      x: 200,
      y: 10
    }
  ]);
});

test("a rounded vertex never passes the middle of its sides", () => {
  const [, arc] = commandsOf(
    resolveClipShape({
      shape: shapeOf("polygon(round 80px, 0 0, 100% 0, 100% 100%, 0 100%)"),
      ...SIZE
    })
  );
  assert.equal(arc?.kind === "arc" ? Math.round(arc.radiusX) : 0, 50);
});

test("what has no meaning says so", () => {
  assert.equal(parseClipPath("rect(0 10px 10px)").isValid, false);
  assert.equal(parseClipPath("xywh(0 0 10px)").isValid, false);
  assert.equal(parseClipPath("polygon(round -1px, 0 0, 1px 0)").isValid, false);
  assert.equal(parseClipPath("circle() border-box padding-box").isValid, false);
  assert.equal(parseClipPath("url(#clip)").isValid, false);
  assert.equal(parseClipPath("circle(1px 2px)").isValid, false);
  assert.equal(parseClipPath("polygon(0 0, 1px)").isValid, false);
  assert.equal(parseClipPath("path(M0 0)").isValid, false);
  assert.equal(parseClipPath("blob").isValid, false);
});

test("a shape survives the JSON it travels as", () => {
  const shape = shapeOf("ellipse(30px 20% at right bottom)");
  assert.deepEqual(readClipShape(JSON.stringify(shape)), shape);
});
