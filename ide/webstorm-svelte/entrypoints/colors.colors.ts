import { defineColors } from "intellij-svelte/entrypoints";

import { colorGutter } from "#src/gutter/color-gutter.ts";

export const colors = defineColors({
  filePatterns: ["*.{svelte,ts,js}"],
  run: ({ text, path }) =>
    colorGutter({
      text,
      path
    })
});
