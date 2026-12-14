import { cssValueInlays } from "intellij-svelte/css/previews";
import { defineInlayHints } from "intellij-svelte/entrypoints";

export default defineInlayHints({
  filePatterns: ["*.svelte", "*.css", "*.pcss"],
  run: ({ text, path }) =>
    cssValueInlays({
      text,
      path
    })
});
