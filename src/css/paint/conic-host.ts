import { paintBackground } from "./background.ts";
import { conicBitmapPixels, conicBitmapSize, conicCenter, LARGEST_SIDE } from "./conic-bitmap.ts";
import { readConicSpec } from "#src/css/parse/gradient/spec.js";
import type { ConicSpec } from "#src/css/parse/gradient/spec.js";
import type { ConicHost } from "#src/css/translate/paint/conic-properties.js";
import { writeBuffer } from "#src/media/pixel-buffer.js";
import { BoundedCache } from "#src/win2d/context-2d/content/bounded-cache.js";
import { projectAs } from "#winui/lifetime";
import { ImageBrush } from "#winui/microsoft/ui/xaml/media/ImageBrush";
import { WriteableBitmap } from "#winui/microsoft/ui/xaml/media/imaging/WriteableBitmap";
import { ImageSource } from "#winui/microsoft/ui/xaml/media/ImageSource";

const BYTES_PER_PIXEL = 4;
// Four of the largest bitmaps. A brush an element still shows outlives its place here.
const CACHE_BYTES = 4 * LARGEST_SIDE * LARGEST_SIDE * BYTES_PER_PIXEL;

interface Kept {
  brush: ImageBrush;
  close(): void;
}

let cache: BoundedCache<Kept> | null = null;

function brushOf({ spec, size, center }: {
  spec: ConicSpec;
  size: ReturnType<typeof conicBitmapSize>;
  center: ReturnType<typeof conicCenter>;
}) {
  const bitmap = new WriteableBitmap(size.width, size.height);
  writeBuffer({
    buffer: bitmap.pixelBuffer,
    bytes: conicBitmapPixels({
      spec,
      center,
      ...size
    })
  });
  bitmap.invalidate();
  const brush = new ImageBrush();
  brush.imageSource = projectAs(bitmap, ImageSource);
  return {
    brush,
    // The projection is dropped with the entry; WinUI frees it with its last element.
    close: () => undefined
  };
}

/** What draws conic gradients: a bitmap per gradient and shape, shared by the elements that show it. */
export const nativeConicHost = {
  paintConic({ control, json }) {
    const spec = readConicSpec(json);
    return paintBackground({
      control,
      paintingOf(box) {
        const size = conicBitmapSize(box);
        const center = conicCenter({
          spec,
          ...box
        });
        const key = `${size.width}x${size.height} ${size.aspect} ${center.x} ${center.y} ${json}`;
        return {
          key,
          create() {
            cache ??= new BoundedCache(CACHE_BYTES);
            return cache.get({
              key,
              bytes: size.width * size.height * BYTES_PER_PIXEL,
              create: () => brushOf({
                spec,
                size,
                center
              })
            }).brush;
          }
        };
      }
    });
  }
} satisfies ConicHost;
