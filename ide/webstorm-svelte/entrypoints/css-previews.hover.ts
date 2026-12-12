import { defineHover } from "intellij-svelte/entrypoints";

import { cssPreviewHover } from "#src/hover/css-preview-hover.ts";
import { themeForeground } from "#src/language/theme-foreground.ts";
import { settings } from "#src/settings/settings-store.ts";

export const hover = defineHover({
  filePatterns: ["*.{svelte,css,pcss}"],
  async run({ text, path, offset }) {
    return cssPreviewHover({
      text,
      path,
      offset,
      settings: settings.get(),
      foreground: await themeForeground()
    });
  }
});
