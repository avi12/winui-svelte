import { lower } from "#src/css/translate/properties/test-support/fixtures.js";
import { objectPlacement } from "#src/css/parse/paint/object-placement.js";
import { CENTER } from "#src/css/parse/paint/clip/position.js";
import { objectGroups } from "./object-properties.ts";
import type { WriteSeam } from "#src/css/translate/engine/property-kit.js";
import assert from "node:assert/strict";
import { test } from "node:test";

const SIZE = "width: 100px; height: 60px";

function imageOf(declarations: string) {
  const result = lower({
    elementType: "image",
    declarations
  });
  assert.deepEqual(result.errors, [], declarations);
  return {
    setters: new Map(result.setters),
    placement: JSON.parse(result.writes.find(([target]) => target === "object-placement")?.[1] ?? "null")
  };
}

test("an image with a size of its own is placed by the window, and keeps its alignment", () => {
  const { setters, placement } = imageOf(`${SIZE}; object-fit: cover; object-position: right 10px`);
  assert.equal(setters.get("Stretch"), "UniformToFill");
  assert.equal(setters.has("HorizontalAlignment"), false);
  assert.deepEqual(placement, {
    fit: "cover",
    position: {
      x: {
        percent: 100,
        pixels: 0
      },
      y: {
        percent: 0,
        pixels: 10
      }
    },
    width: 100,
    height: 60
  });
});

test("an image with none is laid out in all its room, where its alignment is the position", () => {
  const placed = imageOf("object-fit: none; object-position: left bottom").setters;
  assert.deepEqual([placed.get("HorizontalAlignment"), placed.get("VerticalAlignment")], ["Left", "Bottom"]);
  assert.equal(imageOf("object-fit: cover; justify-self: end").setters.get("HorizontalAlignment"), "Right", "justify-self says where the image goes");
  assert.equal(imageOf("object-fit: contain").setters.has("HorizontalAlignment"), false, "one that fits is in the middle already");
});

test("fill has nothing to place, and scale-down is taken", () => {
  assert.equal(imageOf("object-fit: fill").placement, null);
  assert.equal(imageOf("object-fit: scale-down").placement.fit, "scale-down");
});

test("what is no fit, no position or no image is an error", () => {
  function errorOf({ elementType, declarations }: {
    elementType: string;
    declarations: string;
  }) {
    return lower({
      elementType,
      declarations
    }).errors.join();
  }
  assert.match(
    errorOf({
    elementType: "image",
    declarations: "object-fit: stretch"
  }), /one of fill, contain, cover, none, scale-down/u
  );
  assert.match(
    errorOf({
    elementType: "image",
    declarations: "object-position: middle"
  }), /expected a position/u
  );
  assert.equal(imageOf("object-position: 25% 75%").placement.position.x.percent, 25);
});

const NATURAL = {
  width: 300,
  height: 60
};
const BOX = {
  width: 100,
  height: 60
};
const rows = [
  ["fill", [0, 0, 100, 60]],
  ["contain", [0, 20, 100, 20]],
  ["cover", [-100, 0, 300, 60]],
  ["none", [-100, 0, 300, 60]],
  ["scale-down", [0, 20, 100, 20]]
] as const;

for (const [fit, expected] of rows) {
  test(`object-fit: ${fit} of a wide image, in the middle of its box`, () => {
    const { x, y, width, height } = objectPlacement({
      fit,
      position: CENTER,
      box: BOX,
      natural: NATURAL
    });
    assert.deepEqual([x, y, width, height].map(Math.round), expected);
  });
}

test("scale-down leaves an image smaller than its box as it is", () => {
  const { width, height } = objectPlacement({
    fit: "scale-down",
    position: CENTER,
    box: BOX,
    natural: {
      width: 40,
      height: 20
    }
  });
  assert.deepEqual([width, height], [40, 20]);
});

test("the write reaches the host, and what it returns undoes it", () => {
  const calls: string[] = [];
  const [group] = objectGroups({
    place({ placement }) {
      calls.push(placement.fit);
      return () => calls.push("off");
    }
  });
  const undo = group?.writes["object-placement"]({
    control: {},
    value: JSON.stringify(imageOf(`${SIZE}; object-fit: cover`).placement),
    native: {} as unknown as WriteSeam,
    refreshText() {}
  });
  undo?.();
  assert.deepEqual(calls, ["cover", "off"]);
});
