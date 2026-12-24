import type { readPixels } from "#src/win2d/canvas/resources.js";
import { bitmapFromColors, pixelAt, sharedDevice } from "#src/win2d/canvas/resources.js";
import { assertColor, SLACK } from "#src/win2d/test-support/assert-color.js";
import { centerOf, graphOf, HALF, images, IS_AVAILABLE, RED, render, SIZE, stripes } from "./test-support/pixels.ts";
import assert from "node:assert/strict";
import { test } from "node:test";

test("grayscale(1) turns a red pixel to its luminance", { skip: !IS_AVAILABLE }, () => {
  const pixels = render(
    graphOf({
      filter: "grayscale(1)",
      images: images()
    })
  );
  assertColor({
    actual: centerOf(pixels),
    expected: {
      a: 255,
      r: 54,
      g: 54,
      b: 54
    }
  });
});

test("invert(1) turns red to cyan, and brightness(0.5) halves a channel", { skip: !IS_AVAILABLE }, () => {
  assertColor({
    actual: centerOf(
      render(
        graphOf({
          filter: "invert(1)",
          images: images()
        })
      )
    ),
    expected: {
      a: 255,
      r: 0,
      g: 255,
      b: 255
    }
  });
  assertColor({
    actual: centerOf(
      render(
        graphOf({
          filter: "brightness(0.5)",
          images: images()
        })
      )
    ),
    expected: {
      a: 255,
      r: 128,
      g: 0,
      b: 0
    }
  });
});

test("opacity(0.5) halves the alpha of the pixel", { skip: !IS_AVAILABLE }, () => {
  const { a } = centerOf(
    render(
      graphOf({
        filter: "opacity(0.5)",
        images: images()
      })
    )
  );
  assert.ok(Math.abs(a - HALF * 16) <= SLACK, `alpha ${a}`);
});

test("blur softens the edge between two colours", { skip: !IS_AVAILABLE }, () => {
  const sharp = render(stripes());
  const soft = render(
    graphOf({
      filter: "blur(2px)",
      images: {
        ...images(),
        source: stripes()
      }
    })
  );
  function edgeOf(pixels: ReturnType<typeof readPixels>) {
    return pixelAt({
      pixels,
      x: HALF - 1,
      y: HALF
    });
  }

  assert.equal(edgeOf(sharp).b, 0);
  assert.ok(edgeOf(soft).b > 0 && edgeOf(soft).r < RED.r, `the edge is still sharp: ${JSON.stringify(edgeOf(soft))}`);
});

test("drop-shadow puts a copy of the alpha below the pixel, offset", { skip: !IS_AVAILABLE }, () => {
  const dot = bitmapFromColors({
    creator: sharedDevice(),
    colors: Array.from({ length: SIZE * SIZE }, (_color, i) => i === 4 * SIZE + 4 ? {
      a: 255,
      r: 255,
      g: 255,
      b: 255
    } : {
      a: 0,
      r: 0,
      g: 0,
      b: 0
    }),
    width: SIZE,
    height: SIZE
  });
  const pixels = render(
    graphOf({
      filter: "drop-shadow(4px 4px 0 #000000)",
      images: {
        ...images(),
        source: dot
      }
    })
  );
  assertColor({
    actual: pixelAt({
      pixels,
      x: 4,
      y: 4
    }),
    expected: {
      a: 255,
      r: 255,
      g: 255,
      b: 255
    }
  });
  const shadow = pixelAt({
    pixels,
    x: 8,
    y: 8
  });
  assert.ok(shadow.a > 128 && shadow.r < 32, `no shadow at the offset: ${JSON.stringify(shadow)}`);
});
