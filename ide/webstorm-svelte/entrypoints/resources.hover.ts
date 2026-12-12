import { defineHover } from "intellij-svelte/entrypoints";

import { resourceHover } from "#src/hover/resource-hover.ts";
import { settings } from "#src/settings/settings-store.ts";

export const hover = defineHover({
  filePatterns: ["*.{svelte,css}"],
  run: ({ text, offset }) =>
    resourceHover({
      text,
      offset,
      isEnabled: settings.get().isResourceHintsEnabled
    })
});
