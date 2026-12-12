import { defineInlays } from "intellij-svelte/entrypoints";

import { valueInlays } from "#src/inlays/value-inlays.ts";
import { themeForeground } from "#src/language/theme-foreground.ts";

export const inlays = defineInlays({
  filePatterns: ["*.svelte"],
  async run({ text, path }) {
    return valueInlays({
      text,
      path,
      foreground: await themeForeground()
    });
  }
});
