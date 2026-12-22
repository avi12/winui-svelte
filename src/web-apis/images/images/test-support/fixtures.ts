import { IS_AVAILABLE } from "#src/win2d/test-support/availability.js";
import { ImageData } from "#src/win2d/context-2d/content/image-data.js";
import assert from "node:assert/strict";

// createImageBitmap, ImageDecoder and the canvas encoders. The logic runs over
// a stand-in codec; the encoded bytes and the round trips run over Windows'
// own codecs, headless. Skipped where the Win2D library was not restored
// (bun run restore) or the bindings were not built (bun run build).

export { IS_AVAILABLE };

export const SIZE = 8;

export const CHANNELS = 4;

export const GIF_FRAMES = 2;

export const SMALL_QUALITY = 0.05;

export const BIG_QUALITY = 0.95;

export const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

export const JPEG_SIGNATURE = [0xff, 0xd8, 0xff];

export const GIF_SIGNATURE = "GIF8";

export const BASE64_PNG_PREFIX = "data:image/png;base64,";

// A picture whose pixels differ, so a flip, a crop and a resize are all visible.
/**
 *
 */
export function gradient({ width = SIZE, height = SIZE, alpha = 255 } = {}) {
  const image = new ImageData(width, height);
  for (let row = 0; row < height; row++) {
    for (let column = 0; column < width; column++) {
      const index = (row * width + column) * CHANNELS;
      image.data[index] = column * 30;
      image.data[index + 1] = row * 30;
      image.data[index + 2] = 100;
      image.data[index + 3] = alpha;
    }
  }

  return image;
}

/**
 *
 */
export function fakeCodec() {
  const encoded: {
    type: string;
    quality: number | undefined;
  }[] = [];
  const sizes: string[] = [];
  return {
    encoded,
    sizes,
    codec: {
      canDecode: (type: string) => type === "image/png" || type === "image/gif",
      canEncode: (type: string) => type === "image/png" || type === "image/jpeg",
      async open(bytes: Uint8Array) {
        const frames = bytes[0] ?? 1;
        return {
          type: "image/gif",
          frameCount: frames,
          async decodeFrame({ frameIndex, isOrientationApplied }: {
            frameIndex: number;
            isOrientationApplied: boolean;
          }) {
            const image = new ImageData(2, 1);
            image.data[0] = frameIndex;
            image.data[3] = isOrientationApplied ? 255 : 1;
            return image;
          }
        };
      },
      async encode(request: {
        image: ImageData;
        type: string;
        quality: number | undefined;
      }) {
        sizes.push(`${request.image.width}x${request.image.height}`);
        encoded.push({
          type: request.type,
          quality: request.quality
        });
        return new Uint8Array([request.type === "image/png" ? 1 : 2]);
      }
    }
  };
}

/**
 *
 */
export function blobOf({ bytes, type = "" }: {
  bytes: number[];
  type?: string;
}) {
  return new Blob([new Uint8Array(bytes)], { type });
}

/**
 *
 */
export function pixelsEqual({ actual, expected }: {
  actual: ImageData;
  expected: ImageData;
}) {
  assert.equal(actual.width, expected.width);
  assert.equal(actual.height, expected.height);
  assert.deepEqual([...actual.data], [...expected.data]);
}
