import { defineHover } from "intellij-svelte/entrypoints";

import { pictureHover } from "#src/hover/picture-hover.ts";
import { picturesOf } from "#src/pictures/document-pictures.ts";
import { settings } from "#src/settings/settings-store.ts";

export const hover = defineHover({
  filePatterns: ["*.{svelte,ts,js}"],
  async run(document) {
    return pictureHover({
      pictures: await picturesOf({
        document,
        settings: settings.get()
      }),
      offset: document.offset
    });
  }
});
