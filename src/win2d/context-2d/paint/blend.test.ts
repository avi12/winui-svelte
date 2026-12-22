import { createCanvas2D } from "#src/win2d/context-2d/element/canvas-element.js";
import { BlendModeName } from "#src/win2d/context-2d/names.js";
import { Surface } from "#src/win2d/context-2d/surface.js";
import { roInitialize } from "@microsoft/dynwinrt";
import { pixelAt, readPixels, sharedDevice } from "#src/win2d/canvas/resources.js";
import { initWindowsAppSdk } from "#src/window/bootstrap/bootstrap.js";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";

// The blend modes, headless, against the formulas of the W3C Compositing and
// Blending specification, which browsers follow.

const SIZE = 16;
const SLACK = 3;
const MAX = 255;
const ROOT = path.join(import.meta.dirname, "..", "..", "..", "..");
const IS_AVAILABLE = existsSync(path.join(ROOT, ".winapp", "bin", process.arch, "Microsoft.Graphics.Canvas.dll"))
  && existsSync(path.join(ROOT, "dist", "bindings", "microsoft", "graphics", "canvas", "CanvasDevice.js"));
if (IS_AVAILABLE) {
  roInitialize();
  initWindowsAppSdk();
}

type Rgb = readonly number[];

interface Channels {
  backdrop: number;
  source: number;
}

interface Colors {
  backdrop: Rgb;
  source: Rgb;
}

const luminance = (color: Rgb) => 0.3 * (color[0] ?? 0) + 0.59 * (color[1] ?? 0) + 0.11 * (color[2] ?? 0);
const saturationOf = (color: Rgb) => Math.max(...color) - Math.min(...color);

function clipColor(color: Rgb) {
  const light = luminance(color);
  const low = Math.min(...color);
  const high = Math.max(...color);
  return color.map(channel => {
    const raised = low < 0 ? light + (channel - light) * light / (light - low) : channel;
    return high > 1 ? light + (raised - light) * (1 - light) / (high - light) : raised;
  });
}

function withLuminance({ color, light }: {
  color: Rgb;
  light: number;
}) {
  const delta = light - luminance(color);
  return clipColor(color.map(channel => channel + delta));
}

function withSaturation({ color, saturation }: {
  color: Rgb;
  saturation: number;
}) {
  const low = Math.min(...color);
  const range = Math.max(...color) - low;
  return color.map(channel => range === 0 ? 0 : (channel - low) * saturation / range);
}

function hardLight({ backdrop, source }: Channels) {
  const isDark = source <= 0.5;
  return isDark ? backdrop * 2 * source : backdrop + (2 * source - 1) - backdrop * (2 * source - 1);
}

function softLight({ backdrop, source }: Channels) {
  const isDark = source <= 0.5;
  if (isDark) {
    return backdrop - (1 - 2 * source) * backdrop * (1 - backdrop);
  }

  const isLowBackdrop = backdrop <= 0.25;
  const curve = isLowBackdrop ? ((16 * backdrop - 12) * backdrop + 4) * backdrop : Math.sqrt(backdrop);
  return backdrop + (2 * source - 1) * (curve - backdrop);
}

function colorDodge({ backdrop, source }: Channels) {
  const isBlack = backdrop === 0;
  if (isBlack) {
    return 0;
  }

  const isFull = source === 1;
  return isFull ? 1 : Math.min(1, backdrop / (1 - source));
}

function colorBurn({ backdrop, source }: Channels) {
  const isWhite = backdrop === 1;
  if (isWhite) {
    return 1;
  }

  const isEmpty = source === 0;
  return isEmpty ? 0 : 1 - Math.min(1, (1 - backdrop) / source);
}

function separable(blend: (channels: Channels) => number) {
  return ({ backdrop, source }: Colors) => backdrop.map((channel, i) => blend({
    backdrop: channel,
    source: source[i] ?? 0
  }));
}

const FORMULAS: Record<typeof BlendModeName[keyof typeof BlendModeName], (colors: Colors) => Rgb> = {
  multiply: separable(({ backdrop, source }) => backdrop * source),
  screen: separable(({ backdrop, source }) => backdrop + source - backdrop * source),
  overlay: separable(({ backdrop, source }) => hardLight({
    backdrop: source,
    source: backdrop
  })),
  darken: separable(({ backdrop, source }) => Math.min(backdrop, source)),
  lighten: separable(({ backdrop, source }) => Math.max(backdrop, source)),
  "color-dodge": separable(colorDodge),
  "color-burn": separable(colorBurn),
  "hard-light": separable(hardLight),
  "soft-light": separable(softLight),
  difference: separable(({ backdrop, source }) => Math.abs(backdrop - source)),
  exclusion: separable(({ backdrop, source }) => backdrop + source - 2 * backdrop * source),
  hue: ({ backdrop, source }) => withLuminance({
    color: withSaturation({
      color: source,
      saturation: saturationOf(backdrop)
    }),
    light: luminance(backdrop)
  }),
  saturation: ({ backdrop, source }) => withLuminance({
    color: withSaturation({
      color: backdrop,
      saturation: saturationOf(source)
    }),
    light: luminance(backdrop)
  }),
  color: ({ backdrop, source }) => withLuminance({
    color: source,
    light: luminance(backdrop)
  }),
  luminosity: ({ backdrop, source }) => withLuminance({
    color: backdrop,
    light: luminance(source)
  })
};

// The specification's blend, then source-over; premultiplied, as the pixels are kept.
function expectedPixel({ backdrop, backdropAlpha, source, sourceAlpha, mode }: {
  backdrop: Rgb;
  backdropAlpha: number;
  source: Rgb;
  sourceAlpha: number;
  mode: keyof typeof FORMULAS;
}) {
  const mixed = FORMULAS[mode]({
    backdrop,
    source
  });
  const [red, green, blue] = [0, 1, 2].map(i => MAX * (
    sourceAlpha * (1 - backdropAlpha) * (source[i] ?? 0)
    + sourceAlpha * backdropAlpha * (mixed[i] ?? 0)
    + (1 - sourceAlpha) * backdropAlpha * (backdrop[i] ?? 0)
  ));
  return {
    a: MAX * (sourceAlpha + backdropAlpha * (1 - sourceAlpha)),
    r: red ?? 0,
    g: green ?? 0,
    b: blue ?? 0
  };
}

function canvasOf() {
  const canvas = createCanvas2D({
    width: SIZE,
    height: SIZE
  });
  const context = canvas.getContext("2d");
  assert.ok(context);
  return {
    canvas,
    context
  };
}

function colorAt({ canvas, x, y = 8 }: {
  canvas: ReturnType<typeof createCanvas2D>;
  x: number;
  y?: number;
}) {
  return pixelAt({
    pixels: readPixels(canvas.target),
    x,
    y
  });
}

function assertNear({ actual, expected, label }: {
  actual: ReturnType<typeof pixelAt>;
  expected: ReturnType<typeof pixelAt>;
  label: string;
}) {
  for (const channel of ["a", "r", "g", "b"] as const) {
    const isNear = Math.abs(actual[channel] - expected[channel]) <= SLACK;
    assert.ok(isNear, `${label}: ${JSON.stringify(actual)} is not ${JSON.stringify(expected)}`);
  }
}

const css = ({ color, alpha }: {
  color: Rgb;
  alpha: number;
}) => `rgba(${color.map(channel => Math.round(channel * MAX)).join(", ")}, ${alpha})`;
const PAIRS: [Rgb, Rgb][] = [
  [[0.8, 0.4, 0.2], [0.2, 0.6, 1]],
  [[0.2, 0.2, 0.6], [1, 0.8, 0]],
  [[0, 1, 0.4], [0.6, 0, 0.8]]
];
const ALPHAS: [number, number][] = [[1, 1], [0.6, 0.8]];

test("every blend mode matches the specification, opaque and translucent", { skip: !IS_AVAILABLE }, () => {
  for (const mode of Object.values(BlendModeName)) {
    for (const [backdrop, source] of PAIRS) {
      for (const [backdropAlpha, sourceAlpha] of ALPHAS) {
        const { canvas, context } = canvasOf();
        context.fillStyle = css({
          color: backdrop,
          alpha: backdropAlpha
        });
        context.fillRect(0, 0, SIZE, SIZE);
        context.globalCompositeOperation = mode;
        assert.equal(context.globalCompositeOperation, mode);
        context.fillStyle = css({
          color: source,
          alpha: sourceAlpha
        });
        context.fillRect(0, 0, SIZE / 2, SIZE);
        assertNear({
          actual: colorAt({
            canvas,
            x: 4
          }),
          expected: expectedPixel({
            backdrop,
            backdropAlpha,
            source,
            sourceAlpha,
            mode
          }),
          label: `${mode}, backdrop ${backdrop} at ${backdropAlpha}, source ${source} at ${sourceAlpha}`
        });
      }
    }
  }
});

test("a blend leaves untouched pixels exactly as they were, however often it runs", { skip: !IS_AVAILABLE }, () => {
  const { canvas, context } = canvasOf();
  context.fillStyle = "rgba(200, 100, 40, 0.3)";
  context.fillRect(0, 0, SIZE, SIZE);
  const before = readPixels(canvas.target).bytes;
  context.globalCompositeOperation = "difference";
  context.fillStyle = "white";
  for (let i = 0; i < 50; i++) {
    context.beginPath();
    context.arc(8, 8, 3, 0, 2 * Math.PI);
    context.fill();
  }

  const after = readPixels(canvas.target).bytes;
  // The circle's bounds are 5 to 11, and a pixel those bounds cross may take an
  // antialiased edge (the pixel at 5, 5 reaches inside the radius at 6, 6):
  // every pixel wholly outside them is as before, in its row and its column.
  for (const [x, y] of [[0, 8], [4, 8], [12, 8], [15, 8], [8, 0], [8, 4], [8, 12], [8, 15], [0, 0], [15, 15]] as const) {
    const offset = (y * SIZE + x) * 4;
    assert.deepEqual(after.slice(offset, offset + 4), before.slice(offset, offset + 4), `the pixel at ${x}, ${y}`);
  }
});

test("a blend follows the clip, the transform, the shadow and a resize", { skip: !IS_AVAILABLE }, () => {
  const { canvas, context } = canvasOf();
  const white = () => {
    context.fillStyle = "white";
    context.fillRect(0, 0, SIZE, SIZE);
    context.globalCompositeOperation = "multiply";
  };
  white();
  context.beginPath();
  context.rect(0, 0, 4, SIZE);
  context.clip();
  context.translate(2, 0);
  context.fillStyle = "red";
  context.fillRect(0, 0, SIZE, SIZE);
  const colors = [1, 3, 5].map(x => colorAt({
    canvas,
    x
  }).g);
  assert.deepEqual(colors, [MAX, 0, MAX]);

  canvas.width = SIZE;
  white();
  context.shadowColor = "rgb(0, 255, 255)";
  context.shadowOffsetX = 8;
  context.fillStyle = "yellow";
  context.fillRect(0, 0, 4, SIZE);
  assertNear({
    actual: colorAt({
      canvas,
      x: 10
    }),
    expected: {
      a: MAX,
      r: 0,
      g: MAX,
      b: MAX
    },
    label: "the shadow"
  });
  assertNear({
    actual: colorAt({
      canvas,
      x: 2
    }),
    expected: {
      a: MAX,
      r: MAX,
      g: MAX,
      b: 0
    },
    label: "the shape"
  });
});

test("a surface keeps one backdrop copy, and a resize releases it", { skip: !IS_AVAILABLE }, () => {
  const surface = new Surface({
    device: sharedDevice(),
    width: SIZE,
    height: SIZE
  });
  const region = {
    x: 0,
    y: 0,
    width: SIZE,
    height: SIZE
  };
  const first = surface.backdrop(region);
  assert.equal(surface.backdrop(region), first);
  surface.reset({
    width: SIZE,
    height: SIZE
  });
  assert.throws(() => first.getPixelBytes());
  assert.notEqual(surface.backdrop(region), first);
});
