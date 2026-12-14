import { defineInlayHints } from "intellij-svelte/entrypoints";

import { spotInlays } from "#src/inlays/spot-inlays.ts";
import { themeForeground } from "#src/language/theme-foreground.ts";

export default defineInlayHints({
  filePatterns: ["*.{svelte,ts,js,css,pcss}"],
  async run({ text, path }) {
    return spotInlays({
      text,
      path,
      foreground: await themeForeground()
    });
  }
});
