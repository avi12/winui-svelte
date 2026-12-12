import { defineCompletion } from "intellij-svelte/entrypoints";

import { resourceCompletion } from "#src/completion/resource-completion.ts";
import { settings } from "#src/settings/settings-store.ts";

export const completion = defineCompletion({
  filePatterns: ["*.{svelte,css}"],
  run: ({ text, offset }) =>
    resourceCompletion({
      text,
      offset,
      isEnabled: settings.get().isResourceHintsEnabled
    })
});
