import { type Track, tracksOf } from "#src/css/translate/animation/animation-tracks.js";
import type { AnimationSpec } from "#src/css/translate/animation/animation-xaml.js";
import { loadWinuiCatalogue } from "#src/css/translate/engine/catalogue.js";
import { formatDiagnostic, translateStyleSheet } from "#src/css/translate/translate.js";
import assert from "node:assert/strict";

const resources = loadWinuiCatalogue();

export function translate(css: string) {
  const translation = translateStyleSheet({
    file: "a.svelte",
    css,
    resources
  });
  return {
    sheet: translation.sheet,
    errors: translation.diagnostics.filter(diagnostic => diagnostic.severity === "error").map(formatDiagnostic)
  };
}

export function tracksFor(css: string) {
  const { sheet, errors } = translate(css);
  assert.deepEqual(errors, []);
  const [keyframes] = sheet.keyframes;
  assert.ok(keyframes);
  const tracks = tracksOf({
    keyframes,
    report() {}
  });
  assert.ok(tracks);
  return tracks;
}

const opacityTrack: Track = {
  target: "Opacity",
  kind: "double",
  brush: null,
  isTransform: false,
  frames: [
    {
      offset: 0,
      value: 0,
      easing: null
    },
    {
      offset: 1,
      value: 1,
      easing: null
    }
  ]
};

export function spec(overrides: Partial<AnimationSpec>) {
  return {
    name: "fade",
    durationMs: 1000,
    delayMs: 0,
    easing: "linear",
    iterations: 1,
    direction: "normal",
    fill: "none",
    isPaused: false,
    tracks: [opacityTrack],
    ...overrides
  } satisfies AnimationSpec;
}

export function longhands(css: string) {
  const { sheet, errors } = translate(css);
  assert.deepEqual(errors, []);
  return Object.fromEntries((sheet.rules[0]?.declarations ?? []).map(({ property, value }) => [property, value]));
}

export const FADE_FRAMES = "@keyframes fade { from { opacity: 0 } to { opacity: 1 } }";
