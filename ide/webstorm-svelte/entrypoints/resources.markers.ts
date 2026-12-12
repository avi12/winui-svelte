import { defineMarkers } from "intellij-svelte/entrypoints";

import { resourceMarkers } from "#src/gutter/resource-markers.ts";
import { settings } from "#src/settings/settings-store.ts";

export const markers = defineMarkers({
  filePatterns: ["*.{svelte,css,pcss}"],
  run: ({ text }) =>
    resourceMarkers({
      text,
      isEnabled: settings.get().isResourceHintsEnabled
    })
});
