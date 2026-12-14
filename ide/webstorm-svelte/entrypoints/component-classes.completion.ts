import { defineCompletion } from "intellij-svelte/entrypoints";

import { componentClassCompletion } from "#src/references/component-class-references.ts";

export default defineCompletion({
  filePatterns: ["*.svelte"],
  run: ({ text, offset }) =>
    componentClassCompletion({
      text,
      offset
    })
});
