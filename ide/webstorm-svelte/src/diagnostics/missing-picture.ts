import { PictureState } from "winui-svelte-ide/pictures/picture-load.ts";
import type { ResolvedPicture } from "winui-svelte-ide/pictures/picture-resolve.ts";
import { DiagnosticSeverity } from "intellij-svelte/entrypoints";

/** A warning on the path of a picture whose local file is not there; remote pictures are never looked at. */
export function missingPictureDiagnostics(pictures: ResolvedPicture[]) {
  return pictures
    .filter(({ picture }) => picture.state === PictureState.MISSING && picture.candidates.length > 0)
    .map(({ spot, picture }) => ({
      start: spot.start,
      end: spot.end,
      message: `Picture file not found: ${picture.name}`,
      severity: DiagnosticSeverity.WARNING
    }));
}
