import { parseGradient } from "#src/css/parse/paint/gradients.js";
import type { Gradient } from "#src/css/parse/paint/gradients.js";
import { resolveSized } from "./resolve.ts";
import { gradientXaml } from "./xaml.ts";
import assert from "node:assert/strict";
import { test } from "node:test";

function parsed(text: string) {
  const result = parseGradient(text);
  assert.ok(result.isValid, result.isValid ? "" : result.reason);
  const gradient: Gradient = result.gradient;
  return gradient;
}

function brushOn({ text, width, height }: {
  text: string;
  width: number;
  height: number;
}) {
  const gradient = parsed(text);
  assert.ok(gradient.kind === "sized", `${text} should wait for a size`);
  return gradientXaml(
           resolveSized({
    spec: gradient.spec,
    width,
    height
  })
         );
}

test("px stripes running right or down need no size", () => {
  const gradient = parsed("repeating-linear-gradient(to right, #ff0000 0 5px, #0000ff 5px 10px)");
  assert.ok(gradient.kind === "linear");
  assert.match(gradientXaml(gradient), /StartPoint="0,5" EndPoint="10,5" MappingMode="Absolute" SpreadMethod="Repeat"/u);
});

test("a px stop is a share of the gradient line at the element's size", () => {
  const xaml = brushOn({
    text: "linear-gradient(to left, #ff0000 20px, #0000ff)",
    width: 200,
    height: 50
  });
  assert.match(xaml, /StartPoint="200,25" EndPoint="0,25" MappingMode="Absolute">/u);
  assert.match(xaml, /Offset="0.1"\/><GradientStop Color="#0000FF" Offset="1"/u);
});

test("a stop longer than the element stretches the line to it", () => {
  const xaml = brushOn({
    text: "linear-gradient(to top, #ff0000, #0000ff 200px)",
    width: 10,
    height: 100
  });
  assert.match(xaml, /StartPoint="5,100" EndPoint="5,-100"/u);
});

test("a px radial gradient has a true circle and offsets along its radius", () => {
  const xaml = brushOn({
    text: "repeating-radial-gradient(circle closest-side, #ff0000, #0000ff 10px)",
    width: 200,
    height: 100
  });
  assert.match(xaml, /Center="100,50" GradientOrigin="100,50" RadiusX="10" RadiusY="10" MappingMode="Absolute" SpreadMethod="Repeat"/u);
});

test("a repeating gradient with no span on this size is its last color", () => {
  const xaml = brushOn({
    text: "repeating-linear-gradient(to left, #ff0000 50%, #0000ff 50px)",
    width: 100,
    height: 10
  });
  assert.match(xaml, /<GradientStop Color="#0000FF" Offset="0"\/><GradientStop Color="#0000FF" Offset="1"\/>/u);
});

test("a px center, four-value positions and calc() stops wait for the size", () => {
  assert.match(
    brushOn({
    text: "radial-gradient(circle at 10px 50%, #ff0000, #0000ff)",
    width: 110,
    height: 40
  }), /Center="10,20" GradientOrigin="10,20" RadiusX="101.9804" RadiusY="101.9804" MappingMode="Absolute"/u
  );
  assert.match(
    brushOn({
    text: "radial-gradient(50px 25% at right 10px bottom 20px, #ff0000, #0000ff)",
    width: 100,
    height: 80
  }), /Center="90,60" GradientOrigin="90,60" RadiusX="50" RadiusY="20"/u
  );
  assert.match(
    brushOn({
    text: "linear-gradient(#ff0000 calc(100% - 20px), #0000ff)",
    width: 10,
    height: 100
  }), /<GradientStop Color="#FF0000" Offset="0.8"\/>/u
  );
});
