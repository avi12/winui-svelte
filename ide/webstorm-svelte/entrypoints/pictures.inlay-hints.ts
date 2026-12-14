import { defineInlayHints } from "intellij-svelte/entrypoints";

import { pictureInlays } from "#src/inlays/picture-inlays.ts";
import { picturesOf } from "#src/pictures/document-pictures.ts";
import { settings } from "#src/settings/settings-store.ts";

export default defineInlayHints({
  filePatterns: ["*.{svelte,ts,js}"],
  async run(document) {
    return pictureInlays(
      await picturesOf({
        document,
        settings: settings.get()
      })
    );
  }
});
