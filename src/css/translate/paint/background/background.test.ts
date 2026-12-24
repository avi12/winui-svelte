import { backgroundGroups, backgroundLayerGroups } from "./background-group.ts";
import { usesBackground, usesBackgroundLayers } from "./background-usage.ts";
import { Reader } from "#src/css/parse/syntax/reader.js";
import type { LowerOptions } from "#src/css/parse/syntax/reader.js";
import type { WriteSeam } from "#src/css/translate/engine/property-kit.js";
import { gradientGroups } from "#src/css/translate/paint/background-properties.js";
import { conicGradientGroups } from "#src/css/translate/paint/conic-properties.js";
import { lower, setters } from "#src/css/translate/properties/test-support/fixtures.js";
import { translate } from "#src/css/translate/translate/test-support/fixtures.js";
import { readBackgroundSpec } from "#src/css/parse/background/background-schema.js";
import assert from "node:assert/strict";
import { test } from "node:test";

function backgroundOf(declarations: string) {
  return new Map(setters({
    elementType: "border",
    declarations
  }));
}

function layersOf(declarations: string) {
  const result = lower({
    elementType: "border",
    declarations
  });
  assert.deepEqual(result.errors, [], declarations);
  const json = new Map(result.writes).get("background-layers");
  assert.ok(json !== undefined, `${declarations} is not painted in layers`);
  return readBackgroundSpec(json);
}

function errorOf(declarations: string) {
  const { errors } = lower({
    elementType: "border",
    declarations
  });
  assert.equal(errors.length, 1, `${declarations}: ${errors.join(" | ")}`);
  return errors[0] ?? "";
}

function ruleOf(css: string) {
  const [rule] = translate({ css }).sheet.rules;
  assert.ok(rule !== undefined);
  return rule;
}

test("one image an ImageBrush draws at every size is that brush", () => {
  const cases = [
    ["background-image: url(a.png); background-size: cover", "<ImageBrush ImageSource=\"a.png\" Stretch=\"UniformToFill\" AlignmentX=\"Left\" AlignmentY=\"Top\"></ImageBrush>"],
    ["background: url('a.png') center / contain no-repeat", "<ImageBrush ImageSource=\"a.png\" Stretch=\"Uniform\" AlignmentX=\"Center\" AlignmentY=\"Center\"></ImageBrush>"],
    ["background-image: url(a.png); background-size: 100% 100%", "<ImageBrush ImageSource=\"a.png\" Stretch=\"Fill\"></ImageBrush>"],
    ["background: url(a.png) right bottom no-repeat", "<ImageBrush ImageSource=\"a.png\" Stretch=\"None\" AlignmentX=\"Right\" AlignmentY=\"Bottom\"></ImageBrush>"],
    ["background: url(a.png) right 10px top 5px no-repeat", "<ImageBrush ImageSource=\"a.png\" Stretch=\"None\" AlignmentX=\"Right\" AlignmentY=\"Top\"><ImageBrush.Transform><TranslateTransform X=\"-10\" Y=\"5\"/></ImageBrush.Transform></ImageBrush>"],
    ["background: url(a.png) 100% 50% / 50% 20% no-repeat", "<ImageBrush ImageSource=\"a.png\" Stretch=\"Fill\"><ImageBrush.RelativeTransform><CompositeTransform ScaleX=\"0.5\" ScaleY=\"0.2\" TranslateX=\"0.5\" TranslateY=\"0.4\"/></ImageBrush.RelativeTransform></ImageBrush>"],
    ["background-image: url(a.svg); background-size: cover", "<ImageBrush Stretch=\"UniformToFill\" AlignmentX=\"Left\" AlignmentY=\"Top\"><ImageBrush.ImageSource><SvgImageSource UriSource=\"a.svg\"/></ImageBrush.ImageSource></ImageBrush>"],
    ["background-image: image-set('a.png' 1x, 'b.png' 2x); background-size: cover", "<ImageBrush ImageSource=\"b.png\" Stretch=\"UniformToFill\" AlignmentX=\"Left\" AlignmentY=\"Top\"></ImageBrush>"]
  ] as const;
  for (const [declarations, xaml] of cases) {
    assert.equal(backgroundOf(declarations).get("Background"), xaml, declarations);
  }
});

test("an image placed from the border's edge is mapped to it", () => {
  const found = backgroundOf("background-image: url(a.png); background-size: cover; background-origin: border-box");
  assert.equal(found.get("BackgroundSizing"), "OuterBorderEdge");
  assert.match(found.get("Background") ?? "", /^<ImageBrush/u);
});

test("an image repeats unless it is told not to, which takes a surface", () => {
  const { layers } = layersOf("background-image: url(a.png)");
  assert.deepEqual(layers.map(({ source, across, down }) => [source.kind, across, down]), [["image", undefined, undefined]]);
  assert.equal(layersOf("background: url(a.png) repeat-x").layers[0]?.down, "no-repeat");
  assert.equal(layersOf("background-image: url(a.png); background-repeat: space round").layers[0]?.across, "space");
  assert.deepEqual(layersOf("background: url(a.png) 0 0 / 40px auto no-repeat").layers[0]?.size, {
    width: {
      percent: 0,
      pixels: 40
    },
    height: null
  });
});

test("several images are layers, the first on top, over the color", () => {
  const spec = layersOf("background: linear-gradient(red, transparent), url(a.png) center / cover, navy");
  assert.equal(spec.color, "#000080");
  assert.deepEqual(spec.layers.map(({ source, size }) => [source.kind, size]), [["gradient", undefined], ["image", "cover"]]);
  assert.equal(layersOf("background-image: linear-gradient(red, blue), none, url(a.png)").layers.length, 2);
});

test("each layer has its own blend mode, a shorter list repeating", () => {
  const { layers } = layersOf("background-image: linear-gradient(red, blue), url(a.png), url(b.png); background-blend-mode: multiply, normal");
  assert.deepEqual(layers.map(({ blend }) => blend), ["multiply", undefined, "multiply"]);
});

test("a color under a file shows through it, unless the file has no transparency by its name", () => {
  assert.equal(layersOf("background: #222222 url(a.png) center / cover").color, "#222222");
  assert.match(backgroundOf("background: #222222 url(a.jpg) center / cover").get("Background") ?? "", /^<ImageBrush/u);
  assert.deepEqual(layersOf("background: var(--accent-fill-color-default) url(a.png) no-repeat").color, { key: "AccentFillColorDefaultBrush" });
});

test("a color under a gradient goes into its stops", () => {
  assert.match(backgroundOf("background: linear-gradient(red, transparent), #000080").get("Background") ?? "", /Color="#000080" Offset="1"/u);
  assert.match(backgroundOf("background-color: #000080; background-image: linear-gradient(red, transparent)").get("Background") ?? "", /Color="#FF0000" Offset="0"\/><GradientStop Color="#000080" Offset="1"/u);
  assert.match(backgroundOf("background: #000000 linear-gradient(rgb(255 255 255 / 0.5), red)").get("Background") ?? "", /Color="#808080" Offset="0"/u);
});

test("a gradient of a size of its own is tiled, and one that fills the element is a brush", () => {
  assert.equal(layersOf("background-image: conic-gradient(red, blue); background-size: 20px 20px").layers[0]?.source.kind, "conic");
  assert.match(backgroundOf("background: linear-gradient(red, blue) center / cover no-repeat").get("Background") ?? "", /^<LinearGradientBrush/u);
});

test("background-clip: text gives the image to the text", () => {
  const found = new Map(setters({
    elementType: "text-block",
    declarations: "background: linear-gradient(to right, red, blue); background-clip: text; color: transparent"
  }));
  assert.match(found.get("Foreground") ?? "", /^<LinearGradientBrush StartPoint="0,0.5"/u);
  assert.equal(found.get("Background"), undefined);
  assert.deepEqual(
    setters({
    elementType: "text-block",
    declarations: "background-image: linear-gradient(red, blue); -webkit-background-clip: text; -webkit-text-fill-color: transparent"
  }).map(([property]) => property), ["Foreground"]
  );
});

test("background-clip: content-box paints the color inside the padding", () => {
  assert.deepEqual(layersOf("background-color: red; background-clip: content-box"), {
    color: "#FF0000",
    clip: "content-box",
    layers: []
  });
});

test("what cannot be drawn says so, at the longhand it is about", () => {
  const cases: [string, RegExp][] = [
    ["background-image: url(a.svg)", /a\.svg is an SVG, which WinUI draws as the only image of an element, once/u],
    ["background-image: linear-gradient(red, blue), url(a.png); background-clip: text", /background-clip: text takes one image/u],
    ["background-image: linear-gradient(red 10px, blue 20%); background-clip: text", /with background-clip: text the gradient is linear or radial/u],
    ["background-size: large", /background-size: expected auto, cover, contain/u],
    ["background-image: url(a.png); background-repeat: often", /background-repeat: expected repeat/u],
    ["background-image: url(a.png); background-blend-mode: mix", /background-blend-mode: expected normal, multiply/u],
    ["background-position: 1px 2px 3px 4px", /background-position: expected sides/u],
    ["background: red, url(a.png)", /a color belongs to the last layer/u],
    ["background: url(a.png) url(b.png)", /expected one of each of an image/u],
    ["background: url(a.png) center /", /expected a size after the slash/u],
    ["background: url(a.png) sideways", /expected an image, a position \/ size/u],
    ["background-attachment: fixed", /background-attachment: expected scroll, found "fixed"/u]
  ];
  for (const [declarations, pattern] of cases) {
    assert.match(errorOf(declarations), pattern, declarations);
  }
});

test("a rule asks for the groups it needs and no more", () => {
  const cases: [string, boolean, boolean][] = [
    [".a { background: red }", false, false],
    [".a { background-image: linear-gradient(red, blue) }", false, false],
    [".a { background: linear-gradient(red, blue); background-clip: text }", false, false],
    [".a { background: url(a.png) center / cover }", true, false],
    [".a { background-image: url(a.png) }", true, true],
    [".a { background-size: cover }", true, false],
    [".a { background-size: 40px }", true, true],
    [".a { background: linear-gradient(red, blue), linear-gradient(blue, red) }", true, true]
  ];
  for (const [css, isBackground, isLayered] of cases) {
    const rule = ruleOf(css);
    assert.deepEqual([usesBackground(rule), usesBackgroundLayers(rule)], [isBackground, isLayered], css);
  }
});

test("a later background without an image takes the image of an earlier rule off", () => {
  const { sheet } = translate({ css: ".a { background: linear-gradient(red, blue) } .a.b { background: green }" });
  assert.deepEqual(sheet.rules[1]?.declarations.map(({ property, value }) => `${property}: ${value}`), ["background-image: none", "background-color: green"]);
  const plain = translate({ css: ".a { background: green }" }).sheet;
  assert.deepEqual(plain.rules[0]?.declarations.map(({ property }) => property), ["background-color"]);
});

test("a file is named by its way from the root of the app", () => {
  const { sheet } = translate({ css: ".a { background-image: url(./img/a.png); background-size: cover } .b { background: url(https://example.com/a.png) center / cover }" });
  const values = sheet.rules.map(rule => rule.declarations.find(({ property }) => property === "background-image")?.value);
  assert.deepEqual(values, ["url(\"img/a.png\")", "url(\"https://example.com/a.png\")"]);
});

test("light-dark() and a custom property take whole images", () => {
  const { sheet } = translate({ css: ":root { --hero: linear-gradient(red, blue) } .a { background-image: light-dark(var(--hero), linear-gradient(blue, red)) }" });
  assert.deepEqual(sheet.rules.map(rule => [rule.media?.query, rule.declarations[0]?.value]), [
    [undefined, "linear-gradient(red, blue)"],
    ["(prefers-color-scheme: dark)", "linear-gradient(blue, red)"]
  ]);
});

test("a stop can be a color of the theme", () => {
  const { sheet, diagnostics } = translate({ css: ".a { background-image: linear-gradient(AccentColor, var(--card-background-fill-color-default)) }" });
  assert.deepEqual(diagnostics, []);
  assert.equal(sheet.rules[0]?.declarations[0]?.value, "linear-gradient(resource(SystemAccentColor), resource(CardBackgroundFillColorDefault))");
});

const NATIVE_UNUSED = {
  loadDictionary: () => ({}),
  mergeIntoControl: () => () => undefined,
  setGridDefinitions() {},
  setComposition: () => () => undefined,
  setTransition: () => () => undefined,
  assign() {},
  subscribe: () => null,
  read: () => undefined,
  animate: () => () => undefined,
  hold: () => () => undefined
} satisfies WriteSeam;

test("the write of a background in layers is painted on its element, and taken off by what the painter returns", () => {
  const calls: string[] = [];
  const [group] = backgroundLayerGroups({
    paintLayers({ json }) {
      calls.push(`paint ${json}`);
      return () => calls.push("take off");
    }
  });
  const undo = group?.writes?.["background-layers"]({
    control: {},
    value: "{}",
    native: NATIVE_UNUSED,
    refreshText() {}
  });
  undo?.();
  assert.deepEqual(calls, ["paint {}", "take off"]);
});

test("a window without the painter says so where a style attribute asks for tiles", () => {
  const messages: string[] = [];
  const [group] = backgroundGroups({
    addressOf: url => `file:///C:/app/${url}`,
    canPaint: () => false
  });
  function loweredFor(declarations: Readonly<Record<string, string>>) {
    const options = {
      elementType: "border",
      resolveVariable: () => ({
        isFound: false,
        reason: ""
      }),
      hasStyle: () => false,
      report({ message }) {
        messages.push(message);
      }
    } satisfies LowerOptions;
    const computed = new Map(Object.entries(declarations).map(([property, value]) => [property, {
      property,
      value,
      isImportant: false,
      at: {
        line: 1,
        column: 1
      }
    }]));
    return group?.lower({
      options,
      computed,
      readers: new Map(),
      reading: member => new Reader(computed.get(member) ?? assert.fail(member), options)
    });
  }

  assert.deepEqual(loweredFor({ "background-image": "url(a.png)" }), []);
  assert.match(messages[0] ?? "", /whose painter comes with a <style> that has one/u);
  const [brush] = loweredFor({
    "background-image": "url(a.png)",
    "background-size": "cover"
  }) ?? [];
  assert.match(brush?.kind === "content" ? brush.xaml : "", /ImageSource="file:\/\/\/C:\/app\/a\.png"/u);
});

test("a window tells the groups of a background apart by their first member", () => {
  const firsts = [
    ...gradientGroups(),
    ...backgroundGroups(),
    ...backgroundLayerGroups({ paintLayers: () => () => undefined }),
    ...conicGradientGroups({ paintConic: () => () => undefined })
  ].map(({ members }) => members[0]);
  assert.equal(new Set(firsts).size, firsts.length, firsts.join(", "));
  assert.ok(!firsts.includes(undefined));
});
