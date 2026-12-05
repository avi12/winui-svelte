import { watchSize } from "./watch-size.ts";
import assert from "node:assert/strict";
import { test } from "node:test";

test("a size-dependent background is painted again only when the painting changes", () => {
  let box = {
    width: 0,
    height: 0
  };
  let resize: () => void = () => undefined;
  const shown: string[] = [];
  watchSize({
    size: () => box,
    subscribe(handler) {
      resize = handler;
      return () => undefined;
    },
    paintingOf: ({ width }) => ({
      key: `${width}`,
      create: () => `brush ${width}`
    }),
    show: brush => shown.push(brush)
  });
  for (const [width, height] of [[10, 10], [10, 20], [30, 20]]) {
    box = {
      width: width ?? 0,
      height: height ?? 0
    };
    resize();
  }

  assert.deepEqual(shown, ["brush 10", "brush 30"]);
});
