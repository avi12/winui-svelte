import { DomErrorName, domException } from "#src/web-apis/events/dom-exception.js";
import { croppedImage, flippedVertically, premultipliedBgra, resizedImage } from "#src/web-apis/images/image-pixels.js";
import { ImageOrientation, ResizeQuality } from "#src/web-apis/images/image-types.js";
import { activeCodec, type BlobSource, isBlobSource } from "#src/web-apis/images/images/codec.js";
import { sharedDevice } from "#src/win2d/canvas/resources.js";
import { ImageData } from "#src/win2d/context-2d/content/image-data.js";
import { CanvasElement } from "#src/win2d/context-2d/element/canvas-element.js";
import { bufferOf } from "#src/winrt/winrt-buffers.js";
import { CanvasAlphaMode } from "#winui/microsoft/graphics/canvas/CanvasAlphaMode";
import { CanvasBitmap } from "#winui/microsoft/graphics/canvas/CanvasBitmap";
import { DirectXPixelFormat } from "#winui/microsoft/graphics/direct-x/DirectXPixelFormat";

// createImageBitmap, ImageDecoder and the canvas encoders over the Windows
// imaging codecs. The decoded pixels are kept as straight-alpha RGBA (an
// ImageData) and become a Win2D bitmap only when something draws them.

const DPI = 96;

const CANVAS_KIND = "2d";

export const OPEN_FAILED = "The source image could not be decoded";

/** What `createImageBitmap` takes: an encoded image file, pixels, another bitmap or a canvas. */
export type ImageBitmapSource = BlobSource | ImageData | ImageBitmap | CanvasElement;

/** The options `createImageBitmap` takes; the ones the platform has and Windows cannot honor are read and ignored. */
export interface ImageBitmapOptions {
  /** `from-image` (the default) applies the file's own rotation; `flipY` flips the picture upside down. */
  readonly imageOrientation?: ImageOrientation;
  readonly resizeWidth?: number;
  readonly resizeHeight?: number;
  readonly resizeQuality?: ResizeQuality;

  /** Accepted, no effect: the pixels are kept straight and premultiplied when drawn. */
  readonly premultiplyAlpha?: "none" | "premultiply" | "default";

  /** Accepted, no effect: an image is color managed to sRGB. */
  readonly colorSpaceConversion?: "none" | "default";
}

/**
 * The web `ImageBitmap`: decoded pixels `drawImage` and `createPattern` take.
 * `createImageBitmap` makes one; `close()` frees it.
 */
export class ImageBitmap {
  private pixels: ImageData | undefined;
  private native: CanvasBitmap | undefined;

  constructor(image: ImageData) {
    this.pixels = image;
  }

  /** The width in pixels; 0 once closed. */
  get width() {
    return this.pixels?.width ?? 0;
  }

  /** The height in pixels; 0 once closed. */
  get height() {
    return this.pixels?.height ?? 0;
  }

  /**
   * The Win2D bitmap on the shared device, made on first use; this is what
   * `Context2D.drawImage` draws.
   *
   * @throws {DOMException} `InvalidStateError` once closed.
   */
  get target() {
    const pixels = this.toImageData();
    // The generated createFromBytes sends any object, a Uint8Array included, down its IBuffer path.
    this.native ??= CanvasBitmap.createFromBytes(
      sharedDevice(),
      bufferOf(premultipliedBgra(pixels)),
      pixels.width,
      pixels.height,
      DirectXPixelFormat.B8G8R8A8UIntNormalized,
      DPI,
      CanvasAlphaMode.Premultiplied
    );
    return this.native;
  }

  /**
   * Extra: the pixels as RGBA, not premultiplied.
   *
   * @returns The bitmap's own pixels; do not change them.
   * @throws {DOMException} `InvalidStateError` once closed.
   */
  toImageData() {
    if (!this.pixels) {
      throw domException({
        name: DomErrorName.INVALID_STATE,
        message: "The ImageBitmap is closed"
      });
    }

    return this.pixels;
  }

  /** Frees the pixels; the bitmap is then 0 by 0 and cannot be drawn. */
  close() {
    this.native?.close();
    this.native = undefined;
    this.pixels = undefined;
  }

  get [Symbol.toStringTag]() {
    return "ImageBitmap";
  }
}

/**
 * The pixels of a canvas.
 *
 */
export function readCanvas(canvas: CanvasElement) {
  const isEmpty = canvas.width === 0 || canvas.height === 0;
  if (isEmpty) {
    throw domException({
      name: DomErrorName.INVALID_STATE,
      message: "The canvas has no pixels"
    });
  }

  const context = canvas.getContext(CANVAS_KIND);
  const isUnavailable = context === null;
  if (isUnavailable) {
    throw domException({
      name: DomErrorName.INVALID_STATE,
      message: "The canvas has no 2d context"
    });
  }

  return context.getImageData(0, 0, canvas.width, canvas.height);
}

async function decodeBlob({ blob, isOrientationApplied }: {
  blob: BlobSource;
  isOrientationApplied: boolean;
}) {
  const codec = activeCodec();
  const isTypeKnown = blob.type !== "";
  const isTypeRefused = isTypeKnown && !codec.canDecode(blob.type);
  if (isTypeRefused) {
    throw domException({
      name: DomErrorName.INVALID_STATE,
      message: `${OPEN_FAILED}: no codec reads ${blob.type}`
    });
  }

  try {
    const session = await codec.open(new Uint8Array(await blob.arrayBuffer()));
    return await session.decodeFrame({
      frameIndex: 0,
      isOrientationApplied
    });
  } catch (error: unknown) {
    throw domException({
      name: DomErrorName.INVALID_STATE,
      message: `${OPEN_FAILED}: ${error instanceof Error ? error.message : String(error)}`
    });
  }
}

function imageOf({ source, isOrientationApplied }: {
  source: ImageBitmapSource;
  isOrientationApplied: boolean;
}) {
  const isBitmap = source instanceof ImageBitmap;
  if (isBitmap) {
    return source.toImageData();
  }

  const isPixels = source instanceof ImageData;
  if (isPixels) {
    return source;
  }

  const isCanvas = source instanceof CanvasElement;
  if (isCanvas) {
    return readCanvas(source);
  }

  const isBlob = isBlobSource(source);
  if (!isBlob) {
    throw new TypeError("createImageBitmap takes a Blob, ImageData, ImageBitmap or canvas");
  }

  return decodeBlob({
    blob: source,
    isOrientationApplied
  });
}

/**
 * Extra: the RGBA pixels of any `ImageBitmapSource`, as `createImageBitmap`
 * would read it (an image file is decoded with its own rotation applied).
 *
 * @param source - A `Blob`, `File`, `NativeFile`, `ImageData`, `ImageBitmap` or canvas.
 * @returns The pixels; do not change them.
 * @throws {TypeError} For anything else.
 * @throws {DOMException} `InvalidStateError` when a file cannot be decoded.
 */
export function imageDataOf(source: ImageBitmapSource) {
  return imageOf({
    source,
    isOrientationApplied: true
  });
}

function sizeOfResize({ image, options }: {
  image: ImageData;
  options: ImageBitmapOptions;
}) {
  const { resizeWidth, resizeHeight } = options;
  const isWidthGiven = resizeWidth !== undefined;
  const isHeightGiven = resizeHeight !== undefined;
  const isUnchanged = !isWidthGiven && !isHeightGiven;
  if (isUnchanged) {
    return undefined;
  }

  const aspect = image.width / image.height;
  const width = resizeWidth ?? Math.round((resizeHeight ?? 0) * aspect);
  const height = resizeHeight ?? Math.round(width / aspect);
  const isValid = Number.isInteger(width) && Number.isInteger(height) && width > 0 && height > 0;
  if (!isValid) {
    throw domException({
      name: DomErrorName.INVALID_STATE,
      message: "resizeWidth and resizeHeight must be positive integers"
    });
  }

  return {
    width,
    height
  };
}

function rectangleOf(numbers: readonly [number, number, number, number]) {
  const [x, y, width, height] = numbers;
  const isFinite = numbers.every(Number.isFinite);
  const isEmpty = width === 0 || height === 0;
  const isUnusable = !isFinite || isEmpty;
  if (isUnusable) {
    throw new RangeError("The source rectangle must have a width and a height");
  }

  return {
    x,
    y,
    width,
    height
  };
}

/**
 * The web `createImageBitmap`: decodes an image file, or copies pixels, to an
 * `ImageBitmap`, optionally cropped to a source rectangle and resized.
 *
 * @param image - A `Blob` (or `File`, `NativeFile`) of an image file, `ImageData`, an `ImageBitmap` or a canvas.
 * @param first - The options, or the left of the source rectangle.
 * @param top - The top of the source rectangle.
 * @param width - The width of the source rectangle.
 * @param height - The height of the source rectangle.
 * @param last - The options, after a source rectangle.
 * @returns The bitmap.
 * @throws {DOMException} `InvalidStateError` when the file cannot be decoded; `RangeError` for an empty rectangle.
 */
export function createImageBitmap(image: ImageBitmapSource, options?: ImageBitmapOptions): Promise<ImageBitmap>;

export function createImageBitmap(
  image: ImageBitmapSource,
  left: number,
  top: number,
  width: number,
  height: number,
  options?: ImageBitmapOptions
): Promise<ImageBitmap>;

export async function createImageBitmap(
  image: ImageBitmapSource,
  first?: number | ImageBitmapOptions,
  top?: number,
  width?: number,
  height?: number,
  last?: ImageBitmapOptions
) {
  const isCropped = typeof first === "number";
  const options = (isCropped ? last : first) ?? {};
  const isOrientationApplied = options.imageOrientation !== ImageOrientation.NONE;
  let pixels = await imageOf({
    source: image,
    isOrientationApplied
  });
  if (isCropped) {
    pixels = croppedImage({
      image: pixels,
      rectangle: rectangleOf([first, top ?? Number.NaN, width ?? Number.NaN, height ?? Number.NaN])
    });
  }

  const size = sizeOfResize({
    image: pixels,
    options
  });
  if (size) {
    pixels = resizedImage({
      image: pixels,
      ...size,
      quality: options.resizeQuality ?? ResizeQuality.LOW
    });
  }

  const isFlipped = options.imageOrientation === ImageOrientation.FLIP_Y;
  return new ImageBitmap(isFlipped ? flippedVertically(pixels) : pixels);
}
