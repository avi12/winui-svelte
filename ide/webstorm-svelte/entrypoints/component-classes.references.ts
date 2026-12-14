import { defineReferences } from "intellij-svelte/entrypoints";

import { componentClassReferences } from "#src/references/component-class-references.ts";

export default defineReferences({
  filePatterns: ["*.svelte"],
  isCssUsage: true,
  run: ({ text, path }) =>
    componentClassReferences({
      text,
      path
    })
});
