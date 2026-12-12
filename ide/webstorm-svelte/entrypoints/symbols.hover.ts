import { defineHover } from "intellij-svelte/entrypoints";

import { winuiDocs } from "#src/documentation/winui-docs.ts";

export const hover = defineHover({
  filePatterns: ["*.{svelte,css,pcss,ts,js}"],
  run: ({ text, path, offset }) =>
    winuiDocs.hover({
      text,
      path,
      offset,
    }),
});
