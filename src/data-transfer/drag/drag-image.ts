import type { Position } from "./drag-event.ts";
import { NativeFile } from "#src/data-transfer/package/native-file.js";
import { isImageType } from "#src/data-transfer/package/package-io.js";
import { BitmapImage, Uri } from "#src/components/generated/bindings.js";
import { fillImage } from "#src/components/elements/media.js";
import { bufferOf } from "#src/winrt/winrt-buffers.js";
import { decodeDataUri, isDataUri } from "#src/media/data-uri.js";
import type { ImageData } from "#src/win2d/context-2d/content/image-data.js";
import { premultipliedBgra } from "#src/web-apis/images/image-pixels.js";
import { BitmapAlphaMode } from "#winui/windows/graphics/imaging/BitmapAlphaMode";
import { BitmapPixelFormat } from "#winui/windows/graphics/imaging/BitmapPixelFormat";
import { SoftwareBitmap } from "#winui/windows/graphics/imaging/SoftwareBitmap";

// By shape, not `instanceof`: importing ImageBitmap or CanvasElement would put
// Win2D in every app that drags.

/** An `ImageBitmap`, as `createImageBitmap` makes it. */
export interface PixelDragImage {
  toImageData(): ImageData;
}

/** A canvas: its pixels are read when the drag starts. */
export interface CanvasDragImage {
  readonly width: number;
  readonly height: number;
  getContext(kind: "2d"): {
    getImageData(x: number, y: number, width: number, height: number): ImageData;
  } | null;
}

/**
 * What `setDragImage` can turn into a drag picture: an `ImageBitmap`, a canvas,
 * a picture file as `NativeFile`, or the URI (or `data:` URI) of a picture.
 */
export type DragImageSource = PixelDragImage | CanvasDragImage | NativeFile | string;

/** What `setDragImage` was given: the picture, and where the cursor holds it. */
export interface DragImage {
  readonly image: DragImageSource;
  readonly hotspot: Position;
}

/** The part of WinUI's `DragUI` that sets the picture. */
export interface DragVisual<Image> {
  setContentFromSoftwareBitmap(bitmap: SoftwareBitmap, anchor: Position): void;
  setContentFromBitmapImage(image: Image, anchor: Position): void;
}

/** How a picture from a file or an address is made; tests pass fakes. */
export interface BitmapImages<Image> {
  fromUri(uri: string): Image;
  fromBytes(bytes: Uint8Array): Promise<Image>;
}

/** The WinUI `BitmapImage` of an address or of a file's bytes. */
export const winuiBitmapImages: BitmapImages<BitmapImage> = {
  fromUri(uri) {
    const image = new BitmapImage();
    image.uriSource = new Uri(uri);
    return image;
  },
  async fromBytes(bytes) {
    const image = new BitmapImage();
    await fillImage({
      bytes,
      image
    });
    return image;
  }
};

function softwareBitmapOf(pixels: ImageData) {
  return SoftwareBitmap.createCopyFromBuffer(
    bufferOf(premultipliedBgra(pixels)),
    BitmapPixelFormat.Bgra8,
    pixels.width,
    pixels.height,
    BitmapAlphaMode.Premultiplied
  );
}

function pixelsOf(image: PixelDragImage | CanvasDragImage) {
  const isBitmap = "toImageData" in image;
  if (isBitmap) {
    return image.toImageData();
  }

  const hasPixels = image.width > 0 && image.height > 0;
  return hasPixels ? image.getContext("2d")?.getImageData(0, 0, image.width, image.height) : undefined;
}

async function bitmapImageFor<Image>({ source, images }: {
  source: NativeFile | string;
  images: BitmapImages<Image>;
}) {
  const isFile = source instanceof NativeFile;
  if (isFile) {
    return isImageType(source.type) ? images.fromBytes(await source.bytes()) : undefined;
  }

  const isInline = isDataUri(source);
  return isInline ? images.fromBytes(decodeDataUri(source).bytes) : images.fromUri(source);
}

async function setContent<Image>({ picture, visual, images }: {
  picture: DragImage;
  visual: DragVisual<Image>;
  images: BitmapImages<Image>;
}) {
  const { image, hotspot } = picture;
  const isEncoded = typeof image === "string" || image instanceof NativeFile;
  if (isEncoded) {
    const bitmapImage = await bitmapImageFor({
      source: image,
      images
    });
    if (bitmapImage) {
      visual.setContentFromBitmapImage(bitmapImage, hotspot);
    }

    return;
  }

  const pixels = pixelsOf(image);
  if (pixels) {
    visual.setContentFromSoftwareBitmap(softwareBitmapOf(pixels), hotspot);
  }
}

/**
 * Makes the picture WinUI drags. A picture that cannot be made (a closed
 * bitmap, an empty canvas, a file that is no image) leaves WinUI's own
 * preview, as a browser falls back to its default; the drag goes on.
 *
 * @param options - The picture, WinUI's `DragUI` and how bitmap images are made.
 */
export async function applyDragImage<Image>(options: {
  picture: DragImage;
  visual: DragVisual<Image>;
  images: BitmapImages<Image>;
}) {
  await setContent(options).catch(() => undefined);
}
