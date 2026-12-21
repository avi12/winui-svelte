import { lower, resources } from "#src/css/translate/properties/test-support/fixtures.js";
import { translateStyleSheet } from "#src/css/translate/translate.js";
import assert from "node:assert/strict";
import { test } from "node:test";

test("a text-transform WinUI cannot show is a build error", () => {
  const result = lower({
    elementType: "text-block",
    declarations: "text-transform: full-width"
  });
  assert.match(result.errors.join(), /text-transform: expected none, uppercase, lowercase or capitalize/u);
});

test("clip-path becomes a write of the shape, as JSON the window reads", () => {
  const result = lower({
    elementType: null,
    declarations: "clip-path: circle(40% at 10px 20px)"
  });
  assert.deepEqual(result.errors, []);
  const [[target, value] = ["", ""]] = result.writes;
  assert.equal(target, "clip-shape");
  assert.deepEqual(JSON.parse(value), {
    kind: "circle",
    radius: {
      value: 40,
      isPercent: true
    },
    center: {
      x: {
        value: 10,
        isPercent: false
      },
      y: {
        value: 20,
        isPercent: false
      }
    }
  });
  assert.deepEqual(
    lower({
      elementType: null,
      declarations: "clip-path: none"
    }).writes, []
  );
});

test("a clip-path that is not a shape fails the build and says why", () => {
  assert.match(
    lower({
      elementType: null,
      declarations: "clip-path: rect(0 10px 10px 0)"
    }).errors.join(), /rect\(\) has no WinUI meaning/u
  );
  assert.match(
    lower({
      elementType: null,
      declarations: "clip-path: polygon(1px)"
    }).errors.join(), /polygon\(\) takes/u
  );
});

test("aspect-ratio becomes a write of the ratio", () => {
  assert.deepEqual(
    lower({
      elementType: null,
      declarations: "aspect-ratio: 16 / 9"
    }).writes, [["aspect", String(16 / 9)]]
  );
  assert.deepEqual(
    lower({
      elementType: null,
      declarations: "aspect-ratio: auto"
    }).writes, []
  );
  assert.match(
    lower({
      elementType: null,
      declarations: "aspect-ratio: wide"
    }).errors.join(), /aspect-ratio: expected auto/u
  );
});

test("filter, backdrop-filter, mix-blend-mode and mask become one write of the effect graph", () => {
  const result = lower({
    elementType: null,
    declarations: "filter: blur(4px) grayscale(1); backdrop-filter: blur(10px); mix-blend-mode: multiply; mask-image: linear-gradient(black, transparent)"
  });
  assert.deepEqual(result.errors, []);
  assert.equal(result.writes.length, 1);
  const [[target, value] = ["", ""]] = result.writes;
  assert.equal(target, "visual-effects");
  const effects = JSON.parse(value);
  assert.deepEqual(effects.filter.map((step: { kind: string }) => step.kind), ["blur", "matrix"]);
  assert.deepEqual(effects.backdrop, [{
    kind: "blur",
    radius: 10
  }]);
  assert.equal(effects.blend, "multiply");
  assert.equal(effects.mask.kind, "gradient");
});

test("a filter, a blend mode or a mask that is not one fails the build and says why", () => {
  assert.match(
    lower({
      elementType: null,
      declarations: "filter: url(#blur)"
    }).errors.join(), /filter: url\(#blur\) is not a filter function/u
  );
  assert.match(
    lower({
      elementType: null,
      declarations: "mix-blend-mode: plus-lighter"
    }).errors.join(), /is not a blend mode/u
  );
  assert.match(
    lower({
      elementType: null,
      declarations: "mask-image: conic-gradient(red, blue)"
    }).errors.join(), /mask-image: conic-gradient/u
  );
});

test("a calc of px reaches the sheet as the px it comes to", () => {
  const translation = translateStyleSheet({
    file: "t.svelte",
    css: ".t { width: calc(160px + 80px); height: 12px }",
    resources
  });
  const declarations = translation.sheet.rules[0]?.declarations.map(({ property, value }) => [property, value]);
  assert.deepEqual(declarations, [["width", "240px"], ["height", "12px"]]);
});

test("a display transition with allow-discrete is a write the runtime holds a hide for", () => {
  const result = lower({
    elementType: null,
    declarations: "display: none; transition: display 200ms allow-discrete 50ms"
  });
  assert.deepEqual(result.errors, []);
  assert.deepEqual(result.warnings, []);
  const [[target, value] = ["", ""]] = result.writes;
  assert.equal(target, "visibility-transition");
  assert.deepEqual(JSON.parse(value), {
    to: "Collapsed",
    durationMs: 200,
    delayMs: 50
  });
});

test("a keyword property transition with allow-discrete is a write per WinUI property", () => {
  const result = lower({
    elementType: null,
    declarations: "text-align: center; transition: text-align 200ms allow-discrete"
  });
  assert.deepEqual(result.errors, []);
  assert.deepEqual(result.warnings, []);
  const [[target, value] = ["", ""]] = result.writes;
  assert.equal(target, "textalignment-transition");
  assert.deepEqual(JSON.parse(value), {
    to: "Center",
    durationMs: 200,
    delayMs: 0
  });
});

test("a keyword property transition without allow-discrete warns and is dropped", () => {
  const result = lower({
    elementType: null,
    declarations: "text-align: center; transition: text-align 200ms"
  });
  assert.deepEqual(result.writes, []);
  assert.match(result.warnings.join(), /transition: text-align steps instead of blending: add allow-discrete/u);
});

test("a display transition without allow-discrete warns and is dropped", () => {
  const result = lower({
    elementType: null,
    declarations: "display: none; transition: display 200ms"
  });
  assert.deepEqual(result.writes, []);
  assert.match(result.warnings.join(), /transition: display steps instead of blending: add allow-discrete/u);
});

test("a width, height or font-size transition is a write the runtime animates, with the length in px", () => {
  for (const [member, length] of [["width", "120px"], ["height", "40px"], ["font-size", "18px"]] as const) {
    const result = lower({
      elementType: null,
      declarations: `${member}: ${length}; transition: ${member} 300ms ease-out`
    });
    assert.deepEqual(result.errors, []);
    const [[target, value] = ["", ""]] = result.writes;
    assert.equal(target, `${member}-transition`);
    assert.equal(typeof JSON.parse(value).value, "number");
    assert.equal(JSON.parse(value).durationMs, 300);
  }
});

test("a color transition animates the text color written out", () => {
  const result = lower({
    elementType: null,
    declarations: "color: #00ff00; transition: color 1s"
  });
  assert.deepEqual(result.errors, []);
  const [[target, value] = ["", ""]] = result.writes;
  assert.equal(target, "color-transition");
  assert.equal(JSON.parse(value).value, "#00FF00");
});

test("a height transition to auto warns and is dropped", () => {
  const result = lower({
    elementType: null,
    declarations: "height: auto; transition: height 1s"
  });
  assert.deepEqual(result.writes, []);
  assert.match(result.warnings.join(), /height is animated between lengths written in px.*interpolate-size: allow-keywords/u);
});
