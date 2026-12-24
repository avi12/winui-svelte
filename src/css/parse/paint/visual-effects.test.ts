import {
  isNoEffect,
  NO_EFFECTS,
  parseBlendMode,
  readVisualEffects,
  writeVisualEffects
} from "./visual-effects.ts";
import type { VisualEffects } from "./visual-effects.ts";
import { maskLayersOf } from "./mask/mask-longhands.ts";
import assert from "node:assert/strict";
import { test } from "node:test";

test("a blend mode is normal (null) or a keyword", () => {
  assert.deepEqual(parseBlendMode("normal"), {
    isValid: true,
    mode: null
  });
  assert.deepEqual(parseBlendMode("Multiply"), {
    isValid: true,
    mode: "multiply"
  });
  assert.deepEqual(parseBlendMode("plus-lighter"), {
    isValid: true,
    mode: "plus-lighter"
  });
  assert.equal(parseBlendMode("burn").isValid, false);
});

test("effects survive the JSON they travel as, and an empty one is no effect", () => {
  const mask = maskLayersOf(new Map([["mask-image", "radial-gradient(circle, #000, transparent), url(a.png)"], ["mask-size", "cover"]]));
  assert.ok(mask.isValid);
  const effects: VisualEffects = {
    filter: [{
      kind: "blur",
      radius: 3
    }],
    backdrop: [],
    blend: "screen",
    mask: mask.layers
  };
  assert.deepEqual(readVisualEffects(writeVisualEffects(effects)), effects);
  assert.equal(isNoEffect(effects), false);
  assert.equal(isNoEffect(NO_EFFECTS), true);
});
