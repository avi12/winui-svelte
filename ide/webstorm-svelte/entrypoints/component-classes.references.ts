import { defineReferences } from "intellij-svelte/entrypoints";

import { componentClassReferences } from "#src/references/component-class-references.ts";

export const references = defineReferences({
  filePatterns: ["*.svelte"],
  isCssUsage: true,
  run: ({ text, path }) =>
    componentClassReferences({
      text,
      path
    })
});
