import { fitWithin } from "#src/capture/region.js";
import { ImageMimeType, ResizeQuality } from "#src/web-apis/images/image-types.js";
import { resizedImage } from "#src/web-apis/images/image-pixels.js";
import type { ImageBitmap } from "#src/web-apis/images/images/bitmap.js";
import { encodeImage } from "#src/web-apis/images/images/encoding.js";

/**
 * What `ImageCapture.takePhoto` takes. `imageWidth` and `imageHeight` are the
 * standard members, read as the box the photo fits in with its aspect kept
 * (never enlarged); `type` and `quality` are Windows extras a browser ignores.
 */
export interface PhotoSettings {
  readonly imageWidth?: number;
  readonly imageHeight?: number;

  /** Extra: the file type; `image/jpeg` by default, as a browser's camera gives. */
  readonly type?: string;

  /** Extra: 0 to 1, for a lossy type; Windows' own default when left out. */
  readonly quality?: number;
}

/**
 * Encodes a grabbed frame as a photo file, shrunk to fit the settings. The
 * frame stays the caller's to close.
 *
 * @param options - `bitmap`: the frame; `settings`: what `takePhoto` was given.
 * @returns The photo.
 */
export function encodePhoto({ bitmap, settings }: {
  readonly bitmap: ImageBitmap;
  readonly settings: PhotoSettings;
}) {
  const image = bitmap.toImageData();
  const size = fitWithin({
    size: image,
    limits: {
      width: settings.imageWidth,
      height: settings.imageHeight
    }
  });
  const isShrunk = size.width !== image.width || size.height !== image.height;
  return encodeImage({
    image: isShrunk ? resizedImage({
      image,
      ...size,
      quality: ResizeQuality.HIGH
    }) : image,
    type: settings.type ?? ImageMimeType.JPEG,
    quality: settings.quality
  });
}
