import { clear, drawImage } from "#src/win2d/canvas/draw.js";
import { buildEffectGraph } from "#src/win2d/effects/effect-graph.js";
import {
  bitmapFromColors,
  createRenderTarget,
  pixelAt,
  readPixels,
  sharedDevice
} from "#src/win2d/canvas/resources.js";
import { roInitialize } from "@microsoft/dynwinrt";
import { parseFilterList } from "#src/css/parse/paint/filters.js";
import { NO_EFFECTS } from "#src/css/parse/paint/visual-effects.js";
import type { VisualEffects } from "#src/css/parse/paint/visual-effects.js";
import { initWindowsAppSdk } from "#src/window/bootstrap/bootstrap.js";
import { Transform2DEffect } from "#winui/microsoft/graphics/canvas/effects/Transform2DEffect";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import path from "node:path";

// The effect graph of the CSS filters, headless: the graph is built over
// bitmaps, drawn on a render target, and its pixels read back. Skipped where
// the Win2D library was not restored (bun run restore) or the bindings were not
// built (bun run build).

/** The side of the bitmaps, in pixels. */
export const SIZE = 16;
/** Half of it. */
export const HALF = SIZE / 2;
const NATIVE_LIBRARY = path.join(import.meta.dirname, "..", "..", "..", "..", ".winapp", "bin", process.arch, "Microsoft.Graphics.Canvas.dll");
const BINDINGS = path.join(import.meta.dirname, "..", "..", "..", "..", "dist", "bindings", "microsoft", "graphics", "canvas", "CanvasDevice.js");
/** Whether Win2D and its bindings are there to draw with. */
export const IS_AVAILABLE = existsSync(NATIVE_LIBRARY) && existsSync(BINDINGS);

if (IS_AVAILABLE) {
  roInitialize();
  initWindowsAppSdk();
}

/** A bitmap of one color. */
export function solid(color: {
  r: number;
  g: number;
  b: number;
  a?: number;
}) {
  return bitmapFromColors({
    creator: sharedDevice(),
    colors: Array.from({ length: SIZE * SIZE }, () => ({
      a: 255,
      ...color
    })),
    width: SIZE,
    height: SIZE
  });
}

/** A bitmap of two colors, one beside the other. */
export function stripes() {
  return bitmapFromColors({
    creator: sharedDevice(),
    colors: Array.from({ length: SIZE * SIZE }, (_color, i) => i % SIZE < HALF ? {
      a: 255,
      r: 255,
      g: 0,
      b: 0
    } : {
      a: 255,
      r: 0,
      g: 0,
      b: 255
    }),
    width: SIZE,
    height: SIZE
  });
}

/** The effect graph of the CSS over the images. */
export function graphOf({ filter = "none", backdropFilter = "none", blend = null, hasMask = false, images }: {
  filter?: string;
  backdropFilter?: string;
  blend?: string | null;
  hasMask?: boolean;
  images: {
    source: ReturnType<typeof solid>;
    backdrop: ReturnType<typeof solid>;
    mask: ReturnType<typeof solid>;
  };
}) {
  function read(text: string) {
    const result = parseFilterList(text);
    assert.ok(result.isValid, text);
    return result.steps;
  }

  const effects: VisualEffects = {
    ...NO_EFFECTS,
    filter: [...read(filter)],
    backdrop: [...read(backdropFilter)],
    blend,
    mask: hasMask ? [{
      source: {
        kind: "image",
        url: "unused"
      }
    }] : []
  };
  return buildEffectGraph({
    effects,
    sources: {
      ...images,
      shifted({ x, y }) {
        const moved = new Transform2DEffect();
        moved.source = images.source;
        moved.transformMatrix = {
          m11: 1,
          m12: 0,
          m21: 0,
          m22: 1,
          m31: x,
          m32: y
        };
        return moved;
      }
    }
  });
}

/** The pixels of what is drawn. */
export function render(image: Parameters<typeof drawImage>[0]["image"]) {
  const target = createRenderTarget({
    creator: sharedDevice(),
    width: SIZE,
    height: SIZE
  });
  const session = target.createDrawingSession();
  clear({
    session,
    color: {
      a: 0,
      r: 0,
      g: 0,
      b: 0
    }
  });
  drawImage({
    session,
    image
  });
  session.close();
  return readPixels(target);
}

/** The pixel in the middle. */
export function centerOf(pixels: ReturnType<typeof readPixels>) {
  return pixelAt({
    pixels,
    x: HALF,
    y: HALF
  });
}

/** The backdrop and the mask, unless a test says otherwise. */
const GRAY = {
  r: 128,
  g: 128,
  b: 128
};
/** The source, unless a test says otherwise. */
export const RED = {
  r: 255,
  g: 0,
  b: 0
};

/** A source, a backdrop and a mask of one color each. */
export function images({ source = RED, backdrop = GRAY, mask = GRAY, maskAlpha = 255 }: {
  source?: typeof RED;
  backdrop?: typeof GRAY;
  mask?: typeof GRAY;
  maskAlpha?: number;
} = {}) {
  return {
    source: solid(source),
    backdrop: solid(backdrop),
    mask: solid({
      ...mask,
      a: maskAlpha
    })
  };
}
