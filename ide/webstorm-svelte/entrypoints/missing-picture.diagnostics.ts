import { defineDiagnostics } from "intellij-svelte/entrypoints";

import { missingPictureDiagnostics } from "#src/diagnostics/missing-picture.ts";
import { picturesOf } from "#src/pictures/document-pictures.ts";
import { settings } from "#src/settings/settings-store.ts";

export const diagnostics = defineDiagnostics({
  filePatterns: ["*.{svelte,ts,js}"],
  shortName: "WinuiMissingPicture",
  displayName: "winui-svelte picture file not found",
  description: "Flags the path of a picture a winui-svelte prop names when the local file is not there.",
  level: "warning",
  async run(document) {
    return missingPictureDiagnostics(
      await picturesOf({
        document,
        settings: settings.get()
      })
    );
  }
});
