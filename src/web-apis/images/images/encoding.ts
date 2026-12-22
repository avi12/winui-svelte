import { DomErrorName, domException } from "#src/web-apis/events/dom-exception.js";
import { type ImageCodec, ImageMimeType } from "#src/web-apis/images/image-types.js";
import { readCanvas } from "#src/web-apis/images/images/bitmap.js";
import { activeCodec } from "#src/web-apis/images/images/codec.js";
import { pngBytesOf } from "#src/web-apis/images/png-writer.js";
import type { CanvasElement } from "#src/win2d/context-2d/element/canvas-element.js";
import type { ImageData } from "#src/win2d/context-2d/content/image-data.js";

const PNG_DATA_PREFIX = "data:image/png;base64,";

const EMPTY_DATA_URL = "data:,";

/** What a canvas encoder takes besides the canvas. */
interface EncodeOptions {
  readonly canvas: CanvasElement;
  readonly type: string | undefined;
  readonly quality: unknown;
}

function qualityOf(quality: unknown) {
  return typeof quality === "number" ? quality : undefined;
}

// The type that is encoded: the one asked for when Windows can write it, else PNG, as the platform does.
function encodedType({ codec, type }: {
  codec: ImageCodec;
  type: string | undefined;
}) {
  const asked = (type ?? ImageMimeType.PNG).toLowerCase();
  return codec.canEncode(asked) ? asked : ImageMimeType.PNG;
}

/**
 * Encodes pixels to an image file with Windows' codecs: the one encoder the
 * canvas and `ImageCapture.takePhoto` share. A type Windows cannot write gives
 * a PNG, as the platform does.
 *
 * @param options - `image`: the pixels; `type`: the media type asked for; `quality`: 0 to 1 for a lossy type.
 * @returns The file, typed as what was encoded.
 */
export async function encodeImage({ image, type, quality }: {
  readonly image: ImageData;
  readonly type: string | undefined;
  readonly quality: unknown;
}) {
  const codec = activeCodec();
  const encoded = encodedType({
    codec,
    type
  });
  const bytes = await codec.encode({
    image,
    type: encoded,
    quality: qualityOf(quality)
  });
  return new Blob([bytes.slice()], { type: encoded });
}

function encodeCanvas({ canvas, type, quality }: EncodeOptions) {
  const isEmpty = canvas.width === 0 || canvas.height === 0;
  if (isEmpty) {
    return Promise.resolve(undefined);
  }

  return encodeImage({
    image: readCanvas(canvas),
    type,
    quality
  });
}

/** What `convertToBlob` takes. */
export interface ImageEncodeOptions {
  readonly type?: string;
  readonly quality?: number;
}

/** The members `installImageCodecs` adds to a canvas. */
export interface CanvasEncoders {
  /**
   * Encodes the canvas and calls back with the file, or with null when it has
   * no pixels or encoding failed. A type Windows cannot write (WebP) gives a PNG.
   */
  toBlob(callback: (blob: Blob | null) => void, type?: string, quality?: number): void;

  /** The `OffscreenCanvas` form of `toBlob`: a promise of the file. */
  convertToBlob(options?: ImageEncodeOptions): Promise<Blob>;

  /**
   * A `data:` URL of the canvas. It is synchronous, and every Windows encoder
   * is asynchronous, so it is always a PNG whatever the type; use
   * `toDataURLAsync` for JPEG and the rest.
   */
  toDataURL(type?: string, quality?: number): string;

  /** Extra: a `data:` URL of the canvas in the type asked for (PNG when Windows cannot write it). */
  toDataURLAsync(type?: string, quality?: number): Promise<string>;
}

async function dataUrlOf(options: EncodeOptions) {
  const blob = await encodeCanvas(options);
  if (!blob) {
    return EMPTY_DATA_URL;
  }

  const base64 = Buffer.from(await blob.arrayBuffer()).toString("base64");
  return `data:${blob.type};base64,${base64}`;
}

export const canvasEncoders = {
  toBlob(this: CanvasElement, callback: (blob: Blob | null) => void, type?: string, quality?: number) {
    encodeCanvas({
      canvas: this,
      type,
      quality
    }).then(blob => callback(blob ?? null), () => callback(null));
  },
  async convertToBlob(this: CanvasElement, options: ImageEncodeOptions = {}) {
    const blob = await encodeCanvas({
      canvas: this,
      type: options.type,
      quality: options.quality
    });
    if (!blob) {
      throw domException({
        name: DomErrorName.INVALID_STATE,
        message: "The canvas has no pixels"
      });
    }

    return blob;
  },
  toDataURL(this: CanvasElement, _type?: string, _quality?: number) {
    const isEmpty = this.width === 0 || this.height === 0;
    if (isEmpty) {
      return EMPTY_DATA_URL;
    }

    return PNG_DATA_PREFIX + pngBytesOf(readCanvas(this)).toString("base64");
  },
  toDataURLAsync(this: CanvasElement, type?: string, quality?: number) {
    return dataUrlOf({
      canvas: this,
      type,
      quality
    });
  }
};
