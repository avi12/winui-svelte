import { defineInlays } from "intellij-svelte/entrypoints";

import { resourceInlays } from "#src/inlays/resource-inlays.ts";
import { settings } from "#src/settings/settings-store.ts";

export const inlays = defineInlays({
  filePatterns: ["*.{svelte,css,pcss}"],
  run: ({ text }) =>
    resourceInlays({
      text,
      isEnabled: settings.get().isResourceHintsEnabled
    })
});
