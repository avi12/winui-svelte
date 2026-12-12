import { defineInlays } from "intellij-svelte/entrypoints";

import { cssPreviewInlays } from "#src/inlays/css-preview-inlays.ts";
import { themeForeground } from "#src/language/theme-foreground.ts";
import { settings } from "#src/settings/settings-store.ts";

export const inlays = defineInlays({
  filePatterns: ["*.{svelte,css,pcss}"],
  async run({ text, path }) {
    return cssPreviewInlays({
      text,
      path,
      settings: settings.get(),
      foreground: await themeForeground()
    });
  }
});
