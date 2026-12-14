import { cursorHover } from "intellij-svelte/css/previews";
import { defineHover } from "intellij-svelte/entrypoints";

export default defineHover({
  filePatterns: ["*.svelte", "*.css", "*.pcss"],
  run: ({ text, path, offset }) =>
    cursorHover({
      text,
      path,
      offset
    })
});
