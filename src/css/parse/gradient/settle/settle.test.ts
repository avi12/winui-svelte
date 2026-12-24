import { resolveModernColors } from "#src/css/parse/color/modern-colors.js";
import { parseGradient } from "#src/css/parse/paint/gradients.js";
import { splitCommas } from "#src/css/parse/syntax/split.js";
import assert from "node:assert/strict";
import { test } from "node:test";

const MOST_STOPS = 70;

function settled(value: string) {
  return resolveModernColors({ value });
}

function stopsOf(value: string) {
  const text = settled(value);
  return splitCommas(text.slice(text.indexOf("(") + 1, -1));
}

test("a gradient WinUI draws as it is written stays as it is", () => {
  for (const text of ["linear-gradient(red, blue)", "linear-gradient(red, transparent)", "conic-gradient(from 45deg, red 0 20%, blue 20%)", "linear-gradient(red)"]) {
    assert.equal(settled(text), text);
  }
});

test("a color space puts stops along its curve", () => {
  const stops = stopsOf("linear-gradient(to right in oklab, red, blue)");
  assert.equal(stops[0], "to right");
  assert.equal(stops[1], "#FF0000 0%");
  assert.equal(stops.at(-1), "#0000FF 100%");
  // What color-mix(in oklab, red, blue) is
  assert.ok(stops.includes("#8C53A2 50%"), stops.join(" "));
  assert.ok(stops.length < MOST_STOPS);
});

test("the hue goes the way that is asked for", () => {
  assert.ok(stopsOf("linear-gradient(in hsl longer hue, red, blue)").includes("#00FF00 50%"));
  assert.ok(stopsOf("linear-gradient(in hsl, red, blue)").includes("#FF00FF 50%"));
  assert.deepEqual(stopsOf("conic-gradient(in hsl longer hue, red 0deg, red 360deg)").filter(stop => stop.startsWith("#00FFFF")), ["#00FFFF 50%"]);
});

test("a color hint is where the two colors are half and half", () => {
  const stops = stopsOf("linear-gradient(black, 25%, white)");
  const gray = stops.find(stop => stop.endsWith(" 25%"));
  assert.equal(gray, "#808080 25%");
  assert.ok(stopsOf("linear-gradient(black 10px, 20px, white 50px)").includes("#808080 20px"));
});

test("a hint between places in two units is left for the parser to refuse", () => {
  const text = settled("linear-gradient(red 10px, 20%, blue 60px)");
  const result = parseGradient(text);
  assert.ok(!result.isValid);
  assert.match(result.reason, /^the color hint "20%"/u);
});

test("a fade between two opacities is weighed by the opacity", () => {
  const stops = stopsOf("linear-gradient(rgb(255 0 0 / 0.2), rgb(0 0 255 / 1))");
  // Halfway, the color with more opacity has more say
  assert.ok(stops.some(stop => /^#2[0-9A-F]00D[0-9A-F]99 50%$/u.test(stop)), stops.join(" "));
});

test("a color space and transparent keep the color of each side", () => {
  assert.deepEqual(stopsOf("linear-gradient(in srgb-linear, red, transparent, blue)"), [
    "#FF0000 0%",
    "#FF000000 50%",
    "#0000FF00 50%",
    "#0000FF 100%"
  ]);
});

test("a gradient with a newer color function goes through oklab, as CSS has it", () => {
  assert.equal(settled("linear-gradient(color(srgb 1 0 0), blue)"), settled("linear-gradient(in oklab, red, blue)"));
  assert.equal(settled("linear-gradient(hsl(0 100% 50%), blue)"), "linear-gradient(hsl(0 100% 50%), blue)");
});

test("the direction, shape and position stay, on either side of the space", () => {
  assert.match(settled("radial-gradient(circle 50px at 10px 50% in oklab, red, blue)"), /^radial-gradient\(circle 50px at 10px 50%, #FF0000 0%/u);
  assert.match(settled("radial-gradient(in oklab circle, red, blue)"), /^radial-gradient\(circle, #FF0000 0%/u);
  assert.match(settled("repeating-linear-gradient(in oklch shorter hue 45deg, red, blue 20px)"), /^repeating-linear-gradient\(45deg, .*#0000FF 20px\)$/u);
});

test("a gradient whose colors are not known yet, or that names no real space, stays as it is", () => {
  for (const text of ["linear-gradient(in oklab, var(--a), oklch(0.5 0.1 20))", "linear-gradient(in nowhere, red, blue)", "linear-gradient(in oklab longer hue, red, blue)"]) {
    assert.equal(settled(text), text);
  }
});

test("a resource stays a plain stop between colors that are worked out", () => {
  assert.equal(settled("linear-gradient(resource(SystemAccentColor), rgb(255 0 0 / 0.2) 50%, blue)").split(",")[0], "linear-gradient(resource(SystemAccentColor) 0%");
});
