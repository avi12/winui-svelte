import { resolveModernColor, resolveModernColors } from "./modern-colors.ts";
import assert from "node:assert/strict";
import { test } from "node:test";

function color(token: string) {
  return resolveModernColor({ token });
}

function channels(token: string) {
  const digits = (color(token) ?? "").slice(1);
  const offset = digits.length > 6 ? 2 : 0;
  return [0, 2, 4].map(start => Number.parseInt(digits.slice(offset + start, offset + start + 2), 16));
}

function assertClose({ token, expected }: {
  token: string;
  expected: number[];
}) {
  const actual = channels(token);
  for (const [index, value] of actual.entries()) {
    assert.ok(Math.abs(value - (expected[index] ?? 0)) <= 2, `${token}: ${actual} vs ${expected}`);
  }
}

test("oklch, oklab, lab and lch resolve to sRGB", () => {
  assertClose({
    token: "oklch(0.628 0.2577 29.23)",
    expected: [255, 0, 0]
  });
  assertClose({
    token: "oklab(1 0 0)",
    expected: [255, 255, 255]
  });
  assertClose({
    token: "oklab(0 0 0)",
    expected: [0, 0, 0]
  });
  assertClose({
    token: "lab(54.29 80.8 69.89)",
    expected: [255, 0, 0]
  });
  assertClose({
    token: "lch(54.29 106.84 40.85)",
    expected: [255, 0, 0]
  });
});

test("hwb mixes the hue with white and black", () => {
  assert.equal(color("hwb(0 0% 0%)"), "#FF0000");
  assert.equal(color("hwb(120 50% 50%)"), "#808080");
});

test("color-mix in srgb weighs two colors, and keeps the alpha", () => {
  assert.equal(color("color-mix(in srgb, #ff0000, #0000ff)"), "#800080");
  assert.equal(color("color-mix(in srgb, #ff0000 25%, #0000ff)"), "#4000BF");
  assert.match(color("color-mix(in srgb, red 30%, transparent)") ?? "", /^#4D/u);
});

test("color-mix works in every space and returns the end colors at the ends", () => {
  for (const space of ["srgb-linear", "xyz", "xyz-d50", "lab", "lch", "oklab", "oklch", "hsl", "hwb"]) {
    assertClose({
      token: `color-mix(in ${space}, #ff0000 100%, #0000ff 0%)`,
      expected: [255, 0, 0]
    });
    assertClose({
      token: `color-mix(in ${space}, #ff0000 0%, #0000ff 100%)`,
      expected: [0, 0, 255]
    });
  }
});

test("color-mix in a perceptual space differs from srgb, and in linear light is lighter", () => {
  assert.notEqual(color("color-mix(in oklab, #ff0000, #0000ff)"), color("color-mix(in srgb, #ff0000, #0000ff)"));
  assertClose({
    token: "color-mix(in srgb-linear, #000000, #ffffff)",
    expected: [188, 188, 188]
  });
});

test("hue interpolation takes the shorter way by default, and the longer one on request", () => {
  assertClose({
    token: "color-mix(in hsl, hsl(350 100% 50%), hsl(10 100% 50%))",
    expected: [255, 0, 0]
  });
  assertClose({
    token: "color-mix(in hsl longer hue, hsl(350 100% 50%), hsl(10 100% 50%))",
    expected: [0, 255, 255]
  });
});

test("a relative color keeps the origin's channels it does not change", () => {
  assert.equal(color("rgb(from #ff0000 r g b / 0.5)"), "#80FF0000");
  assert.equal(color("rgb(from #102030 calc(r + 16) g b)"), "#202030");
  assertClose({
    token: "oklch(from #ff0000 l c h)",
    expected: [255, 0, 0]
  });
  assertClose({
    token: "hsl(from #ff0000 calc(h + 120) s l)",
    expected: [0, 255, 0]
  });
});

test("a relative color takes the origin's alpha unless it writes one", () => {
  assert.equal(color("rgb(from rgb(0 0 0 / 0.5) r g b)"), "#80000000");
  assert.equal(color("rgb(from rgb(0 0 0 / 0.5) r g b / 1)"), "#000000");
  assert.equal(color("oklch(from color-mix(in oklab, red, blue) l c h)"), color("color-mix(in oklab, red, blue)"));
});

test("an alpha after a slash is kept", () => {
  assert.match(color("oklab(1 0 0 / 0.5)") ?? "", /^#80FFFFFF$/u);
});

test("a color the functions cannot read is null, and a plain color passes through", () => {
  assert.equal(color("color-mix(in nowhere, red, blue)"), null);
  assert.equal(color("oklch(1 2)"), null);
  assert.equal(color("#0af"), "#00AAFF");
});

test("a value with modern colors inside keeps the rest, spelled as CSS does with the alpha last", () => {
  assert.equal(resolveModernColors({ value: "1px solid hwb(0 0% 0%)" }), "1px solid #FF0000");
  assert.equal(resolveModernColors({ value: "oklab(1 0 0) oklab(0 0 0)" }), "#FFFFFF #000000");
  assert.equal(resolveModernColors({ value: "rgb(1 2 3)" }), "rgb(1 2 3)");
  assert.equal(resolveModernColors({ value: "rgb(from #ff0000 r g b / 0.5) blue" }), "#FF000080 blue");
});

test("color() reads every predefined space, white being white in each", () => {
  const whites = [
    "srgb 1 1 1",
    "srgb-linear 1 1 1",
    "display-p3 1 1 1",
    "display-p3-linear 1 1 1",
    "a98-rgb 1 1 1",
    "prophoto-rgb 1 1 1",
    "rec2020 1 1 1",
    "xyz 0.95046 1 1.08906",
    "xyz-d65 0.95046 1 1.08906",
    "xyz-d50 0.9643 1 0.8251"
  ];
  for (const white of whites) {
    assert.equal(color(`color(${white})`), "#FFFFFF", white);
  }

  assert.equal(color("color(srgb 100% 50% 0 / 0.5)"), "#80FF8000");
  assert.equal(color("color(nowhere 1 1 1)"), null);
  assert.equal(color("color(srgb 1 1)"), null);
});

test("the wide spaces decode with their own curves", () => {
  assert.equal(color("color(srgb-linear 0.5 0.5 0.5)"), "#BCBCBC");
  assert.equal(color("color(a98-rgb 0.5 0.5 0.5)"), "#818181");
  assert.equal(color("color(prophoto-rgb 0.5 0.5 0.5)"), "#929292");
  assert.equal(color("color(rec2020 0.5 0.5 0.5)"), "#787878");
  assertClose({
    token: "color(display-p3 0.5 0.2 0.8)",
    expected: [138, 44, 212]
  });
});

test("a color sRGB has not loses chroma, not hue or lightness", () => {
  assertClose({
    token: "color(display-p3 1 0 0)",
    expected: [255, 11, 12]
  });
  assertClose({
    token: "oklch(0.7 0.4 150)",
    expected: [0, 194, 72]
  });
  assert.equal(color("oklch(1 0.4 20)"), "#FFFFFF");
  assert.equal(color("oklch(0 0.4 20)"), "#000000");
});

test("color() takes a relative color in any of its spaces", () => {
  assert.equal(color("color(from red srgb r g b)"), "#FF0000");
  assert.equal(color("color(from red display-p3 r g b / 0.5)"), "#80FF0000");
  assert.equal(color("color(from oklch(0.5 0.1 120) xyz x y z)"), color("oklch(0.5 0.1 120)"));
  assert.equal(color("color(from red srgb calc(r - 0.5) g b)"), "#800000");
});

test("color-mix takes any number of colors, and oklab when it names no space", () => {
  assert.equal(color("color-mix(red, blue)"), color("color-mix(in oklab, red, blue)"));
  assert.equal(color("color-mix(in srgb, red, lime, blue)"), "#555555");
  assert.equal(color("color-mix(in srgb, red 20%, 20% blue, lime)"), "#339933");
  assert.equal(color("color-mix(in srgb, red)"), "#FF0000");
  assert.equal(color("color-mix(in srgb, red 10%, blue 10%)"), "#33800080");
  assert.equal(color("color-mix(in srgb, red 0%, blue 0%)"), null);
  assert.equal(color("color-mix(in srgb, red -10%, blue)"), null);
  assert.equal(color("color-mix(in srgb longer hue, red, blue)"), null);
});

test("a missing component, and the hue of a gray, come from the other color", () => {
  assert.equal(color("color-mix(in srgb, rgb(none 0 0), rgb(200 100 0))"), "#C83200");
  assert.equal(color("color-mix(in oklch, white, blue)"), color("oklch(0.726 0.1566 264.05)"));
  assert.equal(color("color-mix(in oklch, oklch(none 0.1 90), oklch(0.5 0.1 90))"), color("oklch(0.5 0.1 90)"));
  assert.equal(color("color-mix(in srgb, rgb(255 0 0 / none), rgb(255 0 0 / 0.5))"), "#80FF0000");
  assert.equal(color("rgb(none 128 255)"), "#0080FF");
});

test("contrast-color is black or white, whichever is read more easily", () => {
  assert.equal(color("contrast-color(navy)"), "#FFFFFF");
  assert.equal(color("contrast-color(yellow)"), "#000000");
  assert.equal(color("contrast-color(oklch(0.3 0.1 200))"), "#FFFFFF");
  assert.equal(color("contrast-color(nothing)"), null);
});

test("hsl() and hwb() take numbers and percentages together", () => {
  assert.equal(color("hsl(120 50 50%)"), "#40BF40");
  assert.equal(color("hwb(120 10 10%)"), "#1AE61A");
  assert.equal(color("hsl(none 0 50)"), "#808080");
});
