import { createImageFiles } from "#src/css/paint/image-files.js";
import type { SheetPlace } from "#src/css/paint/image-files.js";

let files: ReturnType<typeof createImageFiles> | null = null;
let isPainterThere = false;

/** Where the image files of the window's stylesheets are; a sheet that names one says where it is itself. */
export function imageFiles(place?: SheetPlace) {
  files ??= createImageFiles();
  const isPlaced = place !== undefined;
  if (isPlaced) {
    files.add(place);
  }

  return {
    ...files,
    canPaint: () => isPainterThere
  };
}

/** Says that the painter of layers is in the window. */
export function bringPainter() {
  isPainterThere = true;
}
