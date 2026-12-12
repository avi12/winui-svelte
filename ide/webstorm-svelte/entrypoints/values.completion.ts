import { defineCompletion } from "intellij-svelte/entrypoints";

import { valueCompletion } from "#src/completion/value-completion.ts";
import { themeForeground } from "#src/language/theme-foreground.ts";

export const completion = defineCompletion({
  filePatterns: ["*.svelte"],
  triggerCharacters: ["\"", "'", " ", ","],
  async run({ text, path, offset }) {
    return {
 items: await valueCompletion({
      text,
      path,
      offset,
      foreground: await themeForeground()
    }) 
};
  }
});
