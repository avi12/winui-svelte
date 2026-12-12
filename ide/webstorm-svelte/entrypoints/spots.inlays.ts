import { defineInlays } from "intellij-svelte/entrypoints";

import { spotInlays } from "#src/inlays/spot-inlays.ts";
import { themeForeground } from "#src/language/theme-foreground.ts";

export const inlays = defineInlays({
  filePatterns: ["*.{svelte,ts,js,css,pcss}"],
  async run({ text, path }) {
    return spotInlays({
      text,
      path,
      foreground: await themeForeground()
    });
  }
});
