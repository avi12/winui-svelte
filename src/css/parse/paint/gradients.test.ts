import { parseGradient } from "./gradients.ts";
import type { Gradient } from "./gradients.ts";
import assert from "node:assert/strict";
import { test } from "node:test";

function gradientOf(text: string) {
  const result = parseGradient(text);
  assert.ok(result.isValid, result.isValid ? "" : result.reason);
  const gradient: Gradient = result.gradient;
  assert.ok(gradient.kind === "linear" || gradient.kind === "radial", `${text} needs a size`);
  return gradient;
}

function reasonOf(text: string) {
  const result = parseGradient(text);
  assert.ok(!result.isValid, `${text} should not parse`);
  return result.reason;
}

function lineOf(text: string) {
  const gradient = gradientOf(text);
  assert.equal(gradient.kind, "linear");
  return gradient.kind === "linear" ? [gradient.start, gradient.end] : [];
}

function ellipseOf(text: string) {
  const gradient = gradientOf(text);
  assert.equal(gradient.kind, "radial");
  return gradient.kind === "radial" ? [gradient.center, gradient.radiusX, gradient.radiusY] : [];
}

test("linear: no direction runs top to bottom, ends take 0% and 100%", () => {
  assert.deepEqual(gradientOf("linear-gradient(red, blue)"), {
    kind: "linear",
    start: {
      x: 0.5,
      y: 0
    },
    end: {
      x: 0.5,
      y: 1
    },
    stops: [
      {
        color: "#FF0000",
        offset: 0
      },
      {
        color: "#0000FF",
        offset: 1
      }
    ],
    warnings: []
  });
});

test("linear: side keywords are exact", () => {
  const cases: [string, [number, number], [number, number]][] = [
    ["to top", [0.5, 1], [0.5, 0]],
    ["to right", [0, 0.5], [1, 0.5]],
    ["to bottom", [0.5, 0], [0.5, 1]],
    ["to left", [1, 0.5], [0, 0.5]],
    ["to bottom right", [0, 0], [1, 1]],
    ["to right bottom", [0, 0], [1, 1]],
    ["to top left", [1, 1], [0, 0]]
  ];
  for (const [direction, [startX, startY], [endX, endY]] of cases) {
    assert.deepEqual(
      lineOf(`linear-gradient(${direction}, red, blue)`), [
        {
          x: startX,
          y: startY
        },
        {
          x: endX,
          y: endY
        }
      ], direction
    );
    assert.deepEqual(gradientOf(`linear-gradient(${direction}, red, blue)`).warnings, []);
  }
});

test("linear: cardinal angles are exact", () => {
  for (const angle of ["0deg", "0", "360deg"]) {
    assert.deepEqual(
      lineOf(`linear-gradient(${angle}, red, blue)`), [
        {
          x: 0.5,
          y: 1
        },
        {
          x: 0.5,
          y: 0
        }
      ], angle
    );
    assert.deepEqual(gradientOf(`linear-gradient(${angle}, red, blue)`).warnings, []);
  }

  assert.deepEqual(lineOf("linear-gradient(90deg, red, blue)"), [
    {
      x: 0,
      y: 0.5
    },
    {
      x: 1,
      y: 0.5
    }
  ]);
  assert.deepEqual(lineOf("linear-gradient(180deg, red, blue)"), [
    {
      x: 0.5,
      y: 0
    },
    {
      x: 0.5,
      y: 1
    }
  ]);
});

test("linear: a diagonal angle is the corner-to-corner line of a square, with a warning", () => {
  assert.deepEqual(lineOf("linear-gradient(45deg, red, blue)"), [
    {
      x: 0,
      y: 1
    },
    {
      x: 1,
      y: 0
    }
  ]);
  const { warnings } = gradientOf("linear-gradient(45deg, red, blue)");
  assert.equal(warnings.length, 1);
  assert.match(warnings[0] ?? "", /^45deg is exact on a square element only/u);
});

test("stops: missing positions are spread evenly between their neighbors", () => {
  const even = gradientOf("linear-gradient(red, yellow, lime, blue)");
  assert.deepEqual(even.stops.map(stop => stop.offset), [0, 0.3333, 0.6667, 1]);
  const anchored = gradientOf("linear-gradient(red, yellow, lime 80%, blue)");
  assert.deepEqual(anchored.stops.map(stop => stop.offset), [0, 0.4, 0.8, 1]);
});

test("stops: given positions are kept, and never run backward", () => {
  const gradient = gradientOf("linear-gradient(red 10%, yellow 5%, blue 90%)");
  assert.deepEqual(gradient.stops.map(stop => stop.offset), [0.1, 0.1, 0.9]);
});

test("stops: two positions make a stop that holds its color", () => {
  assert.deepEqual(gradientOf("linear-gradient(red 0% 50%, blue 50% 100%)").stops, [
    {
      color: "#FF0000",
      offset: 0
    },
    {
      color: "#FF0000",
      offset: 0.5
    },
    {
      color: "#0000FF",
      offset: 0.5
    },
    {
      color: "#0000FF",
      offset: 1
    }
  ]);
});

test("stops: colors are spelled the way XAML takes them", () => {
  const gradient = gradientOf("linear-gradient(to right, #0af, rgb(0 0 0 / 0.5) 50%, hsl(120, 100%, 25%))");
  assert.deepEqual(gradient.stops.map(stop => stop.color), ["#00AAFF", "#80000000", "#008000"]);
});

test("stops: transparent fades the neighbor's color, not white", () => {
  assert.deepEqual(gradientOf("linear-gradient(red, transparent)").stops, [
    {
      color: "#FF0000",
      offset: 0
    },
    {
      color: "#00FF0000",
      offset: 1
    }
  ]);
  assert.deepEqual(gradientOf("linear-gradient(red, transparent, blue)").stops, [
    {
      color: "#FF0000",
      offset: 0
    },
    {
      color: "#00FF0000",
      offset: 0.5
    },
    {
      color: "#000000FF",
      offset: 0.5
    },
    {
      color: "#0000FF",
      offset: 1
    }
  ]);
});

test("radial: the default is an ellipse reaching the farthest corner from the middle", () => {
  assert.deepEqual(gradientOf("radial-gradient(red, blue)"), {
    kind: "radial",
    center: {
      x: 0.5,
      y: 0.5
    },
    radiusX: 0.7071,
    radiusY: 0.7071,
    stops: [
      {
        color: "#FF0000",
        offset: 0
      },
      {
        color: "#0000FF",
        offset: 1
      }
    ],
    warnings: []
  });
});

test("radial: size keywords and a position", () => {
  assert.deepEqual(ellipseOf("radial-gradient(closest-side, red, blue)"), [
    {
      x: 0.5,
      y: 0.5
    },
    0.5,
    0.5
  ]);
  assert.deepEqual(ellipseOf("radial-gradient(ellipse farthest-corner at 25% 50%, red, blue)"), [
    {
      x: 0.25,
      y: 0.5
    },
    1.0607,
    0.7071
  ]);
  assert.deepEqual(ellipseOf("radial-gradient(farthest-side at left top, red, blue)"), [
    {
      x: 0,
      y: 0
    },
    1,
    1
  ]);
  assert.deepEqual(ellipseOf("radial-gradient(at top right, red, blue)")[0], {
    x: 1,
    y: 0
  });
  assert.deepEqual(ellipseOf("radial-gradient(at bottom, red, blue)")[0], {
    x: 0.5,
    y: 1
  });
});

test("radial: ellipse radii as percentages", () => {
  assert.deepEqual(ellipseOf("radial-gradient(ellipse 50% 30% at 40% 60%, red, blue)"), [
    {
      x: 0.4,
      y: 0.6
    },
    0.5,
    0.3
  ]);
});

test("radial: a circle is a circle on a square element only, and says so", () => {
  const gradient = gradientOf("radial-gradient(circle closest-side, red, blue)");
  assert.deepEqual(ellipseOf("radial-gradient(circle closest-side, red, blue)").slice(1), [0.5, 0.5]);
  assert.match(gradient.warnings[0] ?? "", /^circle is a circle on a square element only/u);
});

test("malformed gradients say what is wrong", () => {
  const cases: [string, RegExp][] = [
    ["linear-gradient()", /^expected a color stop/u],
    ["linear-gradient(to nowhere, red, blue)", /^expected a direction such as "to right" or "to bottom left", found "to nowhere"$/u],
    ["linear-gradient(to left right, red, blue)", /^expected a direction/u],
    ["linear-gradient(red, sparkly)", /^expected a color stop \(a color and up to two places\), found "sparkly"$/u],
    ["linear-gradient(red 2em, blue)", /^"2em" is not a stop position \(a percentage, a length in px or a calc\(\) of the two\)$/u],
    ["repeating-linear-gradient(to right, red 5px, blue 5px)", /^a repeating gradient needs its first and last stops at different places$/u],
    ["linear-gradient(red 1% 2% 3%, blue)", /^expected a color stop/u],
    ["linear-gradient(red, 50%, blue)", /^the color hint "50%" is worked out by the build/u],
    ["linear-gradient(in oklab, red, blue)", /^a color space \("in oklab"\) is worked out by the build/u],
    ["linear-gradient(var(--a), blue)", /^var\(--a\) cannot be a stop here/u],
    ["repeating-linear-gradient(red 50%, blue 50%)", /^a repeating gradient needs its first and last stops at different places$/u],
    ["conic-gradient(red 10px, blue)", /^"10px" is not a stop position \(an angle in deg or a percentage\)$/u],
    ["conic-gradient(from top, red, blue)", /^expected an angle in deg after "from"/u],
    ["conic-gradient(at left left, red, blue)", /^expected a position after "at"/u],
    ["repeating-conic-gradient(red 90deg, blue 90deg)", /^a repeating gradient needs its first and last stops at different places$/u],
    ["url(a.png)", /^expected linear-gradient\(\), radial-gradient\(\) or conic-gradient\(\), found "url\(a\.png\)"/u],
    ["radial-gradient(50%, red, blue)", /^expected a length in px for the radius of a circle/u],
    ["radial-gradient(ellipse 50px, red, blue)", /^expected a length in px for the radius of a circle/u],
    ["radial-gradient(circle 50% 50%, red, blue)", /^expected one length for the radius of a circle/u],
    ["radial-gradient(closest-side 50% 50%, red, blue)", /^expected a size keyword or lengths for the radii, not both$/u],
    ["radial-gradient(circle ellipse, red, blue)", /^expected a shape, a size or "at <position>"/u],
    ["radial-gradient(sideways, red, blue)", /^expected a color stop/u],
    ["radial-gradient(at nowhere, red, blue)", /^expected a position after "at"/u],
    ["radial-gradient(at, red, blue)", /^expected a position after "at"$/u],
    ["radial-gradient(closest-side at left, red, blue)", /^the gradient's size is zero here/u]
  ];
  for (const [text, pattern] of cases) {
    assert.match(reasonOf(text), pattern, text);
  }
});

function brushOf(text: string) {
  const gradient = gradientOf(text);
  assert.equal(gradient.spread, "Repeat");
  return gradient;
}

function placed(stops: ReturnType<typeof gradientOf>["stops"]) {
  return stops.map(({ color, offset }) => `${color} ${offset}`);
}

test("a repeating linear gradient spans its first to its last stop and repeats", () => {
  const gradient = brushOf("repeating-linear-gradient(to right, #ff0000 10%, #0000ff 30%)");
  assert.equal(gradient.kind, "linear");
  assert.deepEqual(gradient.kind === "linear" ? [gradient.start.x, gradient.end.x] : [], [0.1, 0.3]);
  assert.deepEqual(placed(gradient.stops), ["#FF0000 0", "#0000FF 1"]);
});

test("a repeating radial gradient shrinks its radii to the period", () => {
  const gradient = brushOf("repeating-radial-gradient(closest-side, #ff0000, #0000ff 20%)");
  assert.equal(gradient.kind, "radial");
  assert.equal(gradient.kind === "radial" ? gradient.radiusX : 0, 0.1);
  assert.deepEqual(placed(gradient.stops), ["#FF0000 0", "#0000FF 1"]);
});

test("a repeating radial gradient that starts away from the center rolls its stops over", () => {
  const gradient = brushOf("repeating-radial-gradient(closest-side, #000000 10%, #ffffff 30%)");
  assert.deepEqual(placed(gradient.stops), ["#7F7F7F 0", "#FFFFFF 0.5", "#000000 0.5", "#7F7F7F 1"]);
});

test("one color stop is its color all over", () => {
  assert.deepEqual(placed(gradientOf("linear-gradient(red)").stops), ["#FF0000 0", "#FF0000 1"]);
  assert.deepEqual(placed(gradientOf("repeating-radial-gradient(red)").stops), ["#FF0000 0", "#FF0000 1"]);
});

test("a stop outside the gradient stretches its line, and a radial one is cut at the center", () => {
  const line = gradientOf("linear-gradient(to right, #000000 -50%, #ffffff 150%)");
  assert.deepEqual(line.kind === "linear" ? [line.start.x, line.end.x] : [], [-0.5, 1.5]);
  assert.deepEqual(placed(line.stops), ["#000000 0", "#FFFFFF 1"]);
  const ellipse = gradientOf("radial-gradient(closest-side, #000000 -100%, #ffffff 100%)");
  assert.deepEqual(placed(ellipse.stops), ["#808080 0", "#FFFFFF 1"]);
});

test("a stop can be a WinUI resource, by the key the build writes", () => {
  assert.deepEqual(placed(gradientOf("linear-gradient(resource(SystemAccentColor), red 50%, transparent)").stops), [
    "{ThemeResource SystemAccentColor} 0",
    "#FF0000 0.5",
    "#00FF0000 1"
  ]);
});

test("a radial gradient whose center and radius are in px is the same at every size", () => {
  const gradient = gradientOf("radial-gradient(circle 40px at 50px 20px, red, blue)");
  assert.equal(gradient.mapping, "Absolute");
  assert.deepEqual(gradient.kind === "radial" ? [gradient.center, gradient.radiusX, gradient.radiusY] : [], [{
    x: 50,
    y: 20
  }, 40, 40]);
  assert.deepEqual(gradient.warnings, []);
});
