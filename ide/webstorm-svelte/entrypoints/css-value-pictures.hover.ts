import { cssValueHover } from "intellij-svelte/css/previews";
import { defineHover } from "intellij-svelte/entrypoints";

export const hover = defineHover({
  filePatterns: ["*.svelte", "*.css", "*.pcss"],
  run: ({ text, path, offset }) =>
    cssValueHover({
      text,
      path,
      offset
    })
});
