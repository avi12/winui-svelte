import { maskTiles } from "./mask-layout.ts";
import { maskLayersOf } from "./mask-longhands.ts";
import { MASK_LAYER } from "./mask-schema.ts";
import { maskShorthand } from "./mask-shorthand.ts";
import assert from "node:assert/strict";
import { test } from "node:test";

const GRADIENT = "linear-gradient(black, transparent)";
const BOX = {
  x: 0,
  y: 0,
  width: 100,
  height: 60
};

function layersOf(values: Record<string, string>) {
  const result = maskLayersOf(new Map(Object.entries(values)));
  assert.ok(result.isValid, result.isValid ? "" : result.reason);
  return result.layers;
}

function reasonOf(values: Record<string, string>) {
  const result = maskLayersOf(new Map(Object.entries(values)));
  assert.ok(!result.isValid);
  return `${result.member}: ${result.reason}`;
}

function shorthandOf(text: string) {
  const result = maskShorthand(text);
  assert.ok(result.isValid, result.isValid ? "" : result.reason);
  return Object.fromEntries(result.values);
}

test("a mask of one plain gradient says nothing but its source", () => {
  assert.deepEqual(
    Object.keys(
                     layersOf({
    "mask-image": GRADIENT,
    "mask-position": "0 0",
    "mask-size": "auto",
    "mask-repeat": "repeat",
    "mask-origin": "border-box",
    "mask-clip": "border-box",
    "mask-composite": "add",
    "mask-mode": "match-source"
  })[0] ?? {}
                   ), ["source", "position"]
  );
  assert.deepEqual(layersOf({ "mask-image": "none" }), []);
  assert.deepEqual(layersOf({ "mask-size": "10px" }), []);
});

test("each longhand sets its part, and a shorter list repeats over the images", () => {
  const layers = layersOf({
    "mask-image": `url(a.png), ${GRADIENT}, url("b.png")`,
    "mask-size": "cover, 50% 10px",
    "mask-repeat": "no-repeat, round space, repeat-x",
    "mask-origin": "content-box",
    "mask-clip": "no-clip, padding",
    "mask-composite": "exclude, intersect, subtract",
    "mask-mode": "luminance, alpha",
    "mask-position": "center"
  });
  assert.deepEqual(layers.map(({ source, position, ...rest }) => [source.kind, rest]), [
    ["image", {
      size: "cover",
      across: "no-repeat",
      down: "no-repeat",
      origin: "content-box",
      clip: "no-clip",
      operator: "exclude",
      isLuminance: true
    }],
    ["gradient", {
      size: {
        width: {
          percent: 50,
          pixels: 0
        },
        height: {
          percent: 0,
          pixels: 10
        }
      },
      across: "round",
      down: "space",
      origin: "content-box",
      clip: "padding-box",
      operator: "intersect"
    }],
    ["image", {
      size: "cover",
      down: "no-repeat",
      origin: "content-box",
      clip: "no-clip",
      operator: "subtract",
      isLuminance: true
    }]
  ]);
  assert.deepEqual(layers.map(layer => MASK_LAYER.parse(JSON.parse(JSON.stringify(layer)))), layers);
});

test("a gradient with px stops waits for its tile, and a repeating one says so", () => {
  const [sized, fixed, repeating] = layersOf({
    "mask-image": "linear-gradient(to left, transparent, black 20px), linear-gradient(to right, transparent, black 20px), repeating-linear-gradient(black 0%, transparent 25%)"
  });
  assert.equal(sized?.source.kind, "sized");
  assert.equal(fixed?.source.kind === "gradient" && fixed.source.gradient.isAbsolute, true, "a line from the left needs no size");
  assert.equal(repeating?.source.kind === "gradient" && repeating.source.gradient.isRepeating, true);
});

test("what cannot be read names the longhand", () => {
  assert.match(reasonOf({ "mask-image": "conic-gradient(red, blue)" }), /^mask-image: conic-gradient cannot be a mask/u);
  assert.match(reasonOf({ "mask-image": "url(#shape)" }), /no element for/u);
  assert.match(
    reasonOf({
    "mask-image": GRADIENT,
    "mask-size": "cover 10px"
  }), /^mask-size: expected auto, cover, contain/u
  );
  assert.match(reasonOf({ "mask-repeat": "sometimes" }), /^mask-repeat: .*found "sometimes"/u);
  assert.match(reasonOf({ "mask-clip": "margins" }), /^mask-clip/u);
  assert.match(reasonOf({ "mask-composite": "xor" }), /^mask-composite/u);
  assert.match(reasonOf({ "mask-mode": "light" }), /^mask-mode/u);
  assert.match(reasonOf({ "mask-position": "top top" }), /^mask-position/u);
});

test("the shorthand sorts its words, whatever their order, and resets what it leaves out", () => {
  assert.deepEqual(shorthandOf("no-repeat url(a.png) right 10px bottom 20px / 50% auto padding-box luminance intersect"), {
    "mask-image": "url(a.png)",
    "mask-position": "right 10px bottom 20px",
    "mask-size": "50% auto",
    "mask-repeat": "no-repeat",
    "mask-origin": "padding-box",
    "mask-clip": "padding-box",
    "mask-composite": "intersect",
    "mask-mode": "luminance"
  });
  assert.deepEqual(shorthandOf("none"), {
    "mask-image": "none",
    "mask-position": "0 0",
    "mask-size": "auto",
    "mask-repeat": "repeat",
    "mask-origin": "border-box",
    "mask-clip": "border-box",
    "mask-composite": "add",
    "mask-mode": "match-source"
  });
});

test("the shorthand's layers become lists, and its boxes are the origin and then the clip", () => {
  const values = shorthandOf(`${GRADIENT} content-box no-clip, url(b.png) center / cover content-box padding-box`);
  assert.equal(values["mask-image"], `${GRADIENT}, url(b.png)`);
  assert.equal(values["mask-size"], "auto, cover");
  assert.equal(values["mask-origin"], "content-box");
  assert.equal(values["mask-clip"], "no-clip, padding-box");
  assert.equal(maskShorthand("url(a.png) url(b.png)").isValid, false);
  assert.equal(maskShorthand("url(a.png) wide").isValid, false);
  assert.equal(maskShorthand("url(a.png) center / no-repeat").isValid, false);
});

function tilesOf(values: Record<string, string>) {
  const [layer] = layersOf({
    "mask-image": "url(a.png)",
    ...values
  });
  assert.ok(layer !== undefined);
  return maskTiles({
    layer,
    area: BOX,
    clip: BOX,
    natural: {
      width: 40,
      height: 20
    }
  });
}

const rows: [string, Record<string, string>, {
  tile: number[];
  step: number[];
  filled: number[];
}][] = [
  ["an image is its own size and repeats", {}, {
    tile: [0, 0, 40, 20],
    step: [40, 20],
    filled: [0, 0, 100, 60]
  }],
  ["contain keeps the proportions, centered once", {
    "mask-size": "contain",
    "mask-position": "center",
    "mask-repeat": "no-repeat"
  }, {
    tile: [0, 5, 100, 50],
    step: [100, 50],
    filled: [0, 5, 100, 50]
  }],
  ["cover fills, cut where it does not fit", {
    "mask-size": "cover",
    "mask-position": "right",
    "mask-repeat": "no-repeat"
  }, {
    tile: [-20, 0, 120, 60],
    step: [120, 60],
    filled: [0, 0, 100, 60]
  }],
  ["one length keeps the proportions", {
    "mask-size": "20px",
    "mask-repeat": "repeat-x",
    "mask-position": "0 100%"
  }, {
    tile: [0, 50, 20, 10],
    step: [20, 10],
    filled: [0, 50, 100, 10]
  }],
  ["space shares out what is left over", { "mask-repeat": "space" }, {
    tile: [0, 0, 40, 20],
    step: [60, 20],
    filled: [0, 0, 100, 60]
  }],
  ["round fits a whole number of tiles", { "mask-repeat": "round no-repeat" }, {
    tile: [0, 0, 100 / 3, 20],
    step: [100 / 3, 20],
    filled: [0, 0, 100, 20]
  }]
];

for (const [name, values, expected] of rows) {
  test(`mask tiles: ${name}`, () => {
    const tiles = tilesOf(values);
    assert.ok(tiles !== null);
    const { tile, step, filled } = tiles;
    assert.deepEqual({
      tile: [tile.x, tile.y, tile.width, tile.height],
      step: [step.width, step.height],
      filled: [filled.x, filled.y, filled.width, filled.height]
    }, expected);
  });
}
