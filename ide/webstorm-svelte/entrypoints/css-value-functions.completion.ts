import { cssValueFunctionRows } from "intellij-svelte/css/previews";
import { defineCompletion } from "intellij-svelte/entrypoints";

export const completion = defineCompletion({
  filePatterns: ["*.svelte", "*.css", "*.pcss"],
  triggerCharacters: [":", " "],
  run: ({ text, path, offset }) =>
    cssValueFunctionRows({
      text,
      path,
      offset
    })
});
