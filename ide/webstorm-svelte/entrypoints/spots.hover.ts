import { defineHover } from "intellij-svelte/entrypoints";

import { spotHover } from "#src/hover/spot-hover.ts";
import { themeForeground } from "#src/language/theme-foreground.ts";

export const hover = defineHover({
  filePatterns: ["*.{svelte,ts,js,css,pcss}"],
  async run({ text, path, offset }) {
    return spotHover({
      text,
      path,
      offset,
      foreground: await themeForeground()
    });
  }
});
