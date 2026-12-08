import { swapRedBlue } from "#src/web-apis/images/image-pixels.js";
import { ImageData } from "#src/win2d/context-2d/content/image-data.js";
import { bufferOf, bytesOf } from "#src/winrt/winrt-buffers.js";
import { BitmapAlphaMode } from "#winui/windows/graphics/imaging/BitmapAlphaMode";
import { BitmapPixelFormat } from "#winui/windows/graphics/imaging/BitmapPixelFormat";
import { SoftwareBitmap } from "#winui/windows/graphics/imaging/SoftwareBitmap";
import { Buffer as WinRtBuffer } from "#winui/windows/storage/streams/Buffer";

const CHANNELS = 4;

/** An ImageData as the BGRA bitmap the models read. */
export function bitmapOf({ data, width, height }: ImageData) {
  return SoftwareBitmap.createCopyFromBuffer(
    bufferOf(swapRedBlue(data)),
    BitmapPixelFormat.Bgra8,
    width,
    height,
    BitmapAlphaMode.Straight
  );
}

/** A model's bitmap, of any pixel format, as an ImageData. */
export function imageDataOf(bitmap: SoftwareBitmap) {
  const bgra = SoftwareBitmap.convert(bitmap, BitmapPixelFormat.Bgra8, BitmapAlphaMode.Straight);
  const buffer = new WinRtBuffer(bgra.pixelWidth * bgra.pixelHeight * CHANNELS);
  bgra.copyToBuffer(buffer);
  const image = new ImageData(new Uint8ClampedArray(swapRedBlue(bytesOf(buffer))), bgra.pixelWidth);
  bgra.close();
  return image;
}
