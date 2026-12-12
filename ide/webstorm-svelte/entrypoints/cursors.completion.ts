import { defineCompletion } from "intellij-svelte/entrypoints";

import { cursorCompletion } from "#src/completion/cursor-completion.ts";
import { themeForeground } from "#src/language/theme-foreground.ts";

export const completion = defineCompletion({
  filePatterns: ["*.svelte", "*.css", "*.pcss"],
  triggerCharacters: [":", " "],
  async run({ text, path, offset }) {
    return cursorCompletion({
      text,
      path,
      offset,
      foreground: await themeForeground()
    });
  }
});
