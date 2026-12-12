import { defineHover } from "intellij-svelte/entrypoints";

import { valueHover } from "#src/hover/value-hover.ts";
import { themeForeground } from "#src/language/theme-foreground.ts";

export const hover = defineHover({
  filePatterns: ["*.svelte"],
  async run({ text, path, offset }) {
    return valueHover({
      text,
      path,
      offset,
      foreground: await themeForeground()
    });
  }
});
