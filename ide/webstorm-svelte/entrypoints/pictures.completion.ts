import { defineCompletion } from "intellij-svelte/entrypoints";

import { pictureCompletion } from "#src/completion/picture-completion.ts";

// Each row carries its picture, which takes longer to read than the default wait
const PICTURE_ROWS_TIMEOUT_MS = 1000;

export const completion = defineCompletion({
  filePatterns: ["*.svelte"],
  timeoutMs: PICTURE_ROWS_TIMEOUT_MS,
  triggerCharacters: ["\"", "'", "/"],
  run(document) {
    return pictureCompletion({
      text: document.text,
      path: document.path,
      offset: document.offset
    });
  }
});
