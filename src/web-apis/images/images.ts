import { windowsImageCodec } from "./image-codec-windows.ts";
import type { ImageCodec } from "./image-types.ts";
import { createImageBitmap, ImageBitmap } from "#src/web-apis/images/images/bitmap.js";
import { installed, setInstalled } from "#src/web-apis/images/images/codec.js";
import { ImageDecoder } from "#src/web-apis/images/images/decoder.js";
import { canvasEncoders, type CanvasEncoders } from "#src/web-apis/images/images/encoding.js";
import { defineProperty } from "#src/web-apis/install.js";
import { CanvasElement } from "#src/win2d/context-2d/element/canvas-element.js";

export type { BlobSource } from "#src/web-apis/images/images/codec.js";
export type { ImageBitmapOptions, ImageBitmapSource } from "#src/web-apis/images/images/bitmap.js";
export { createImageBitmap, ImageBitmap, imageDataOf } from "#src/web-apis/images/images/bitmap.js";
export type { ImageDecodeOptions, ImageDecodeResult, ImageDecoderInit } from "#src/web-apis/images/images/decoder.js";
export { ImageDecoder, ImageTrack, ImageTrackList } from "#src/web-apis/images/images/decoder.js";
export type { CanvasEncoders, ImageEncodeOptions } from "#src/web-apis/images/images/encoding.js";

declare module "#src/win2d/context-2d/element/canvas-element.js" {
  // The encoders join the canvas wherever this module is imported.
  interface CanvasElement extends CanvasEncoders {}
}

/** What `installImageCodecs` takes. */
export interface ImageCodecsInstallOptions {
  /** Stands in for Windows' codecs; the tests give one. */
  readonly codec?: ImageCodec;
}

/**
 * Defines `createImageBitmap`, `ImageBitmap` and `ImageDecoder`, and adds
 * `toBlob`, `convertToBlob`, `toDataURL` (and the extra `toDataURLAsync`) to
 * `CanvasElement`. Nothing is defined until this is called.
 *
 * @param options - Test stand-ins.
 * @returns The function that takes it all away again.
 */
export function installImageCodecs(options: ImageCodecsInstallOptions = {}) {
  const previous = installed;
  setInstalled({ codec: options.codec ?? windowsImageCodec() });
  const uninstalls = [
    defineProperty({
      name: "createImageBitmap",
      value: createImageBitmap
    }),
    defineProperty({
      name: "ImageBitmap",
      value: ImageBitmap
    }),
    defineProperty({
      name: "ImageDecoder",
      value: ImageDecoder
    }),
    ...Object.entries(canvasEncoders).map(([name, value]) => defineProperty({
      name,
      value,
      target: CanvasElement.prototype
    }))
  ];
  return () => {
    for (const uninstall of uninstalls.reverse()) {
      uninstall();
    }

    setInstalled(previous);
  };
}
