import { cursorInlays } from "intellij-svelte/css/previews";
import { defineInlays } from "intellij-svelte/entrypoints";

export const inlays = defineInlays({
  filePatterns: ["*.svelte", "*.css", "*.pcss"],
  run: ({ text, path }) =>
    cursorInlays({
      text,
      path
    })
});
