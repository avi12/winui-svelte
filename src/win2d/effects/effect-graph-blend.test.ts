import { drawableBlendModes } from "./effect-graph.ts";
import { BLEND_MODES } from "#src/css/parse/paint/visual-effects.js";
import { assertColor, SLACK } from "#src/win2d/test-support/assert-color.js";
import { centerOf, graphOf, images, IS_AVAILABLE, render, solid } from "./test-support/pixels.ts";
import assert from "node:assert/strict";
import { test } from "node:test";

test("every blend mode the parser knows has a Win2D blend mode, and the other way round", () => {
  assert.deepEqual([...BLEND_MODES].toSorted(), drawableBlendModes().toSorted());
});

test("a mask's alpha is the pixel's alpha", { skip: !IS_AVAILABLE }, () => {
  const { a } = centerOf(
    render(
      graphOf({
        hasMask: true,
        images: images({ maskAlpha: 128 })
      })
    )
  );
  assert.ok(Math.abs(a - 128) <= SLACK, `alpha ${a}`);
});

test("multiply blends the pixel with the backdrop", { skip: !IS_AVAILABLE }, () => {
  assertColor({
    actual: centerOf(
      render(
        graphOf({
          blend: "multiply",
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

test("plus-lighter adds the pixel to the backdrop, and plus-darker takes away what both lack", { skip: !IS_AVAILABLE }, () => {
  const pixels = {
    source: {
      r: 100,
      g: 200,
      b: 0
    },
    backdrop: {
      r: 100,
      g: 100,
      b: 200
    }
  };
  assertColor({
    actual: centerOf(
      render(
        graphOf({
          blend: "plus-lighter",
          images: images(pixels)
        })
      )
    ),
    expected: {
      a: 255,
      r: 200,
      g: 255,
      b: 200
    }
  });
  assertColor({
    actual: centerOf(
      render(
        graphOf({
          blend: "plus-darker",
          images: images(pixels)
        })
      )
    ),
    expected: {
      a: 255,
      r: 0,
      g: 45,
      b: 0
    }
  });
});

test("a backdrop filter draws the filtered backdrop under a pixel that lets it through", { skip: !IS_AVAILABLE }, () => {
  assertColor({
    actual: centerOf(
      render(
        graphOf({
          backdropFilter: "invert(1)",
          images: {
            ...images({
              backdrop: {
                r: 255,
                g: 0,
                b: 0
              }
            }),
            source: solid({
              r: 0,
              g: 0,
              b: 0,
              a: 0
            })
          }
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
});
