import { PreviewKind } from "./preview-handler.ts";
import { windowsImageCodec } from "#src/web-apis/image-codec-windows.js";
import { ImageMimeType } from "#src/web-apis/image-types.js";
import type { ImageCodec } from "#src/web-apis/image-types.js";
import { swapRedBlue } from "#src/web-apis/image-pixels.js";
import { ImageData } from "#src/win2d/context-2d/image-data.js";
import { bytesOf } from "#src/winrt-buffers.js";
import type { UIElement } from "#winui/microsoft/ui/xaml/UIElement";
import { RenderTargetBitmap } from "#winui/microsoft/ui/xaml/media/imaging/RenderTargetBitmap";

const CHANNELS = 4;
const ALPHA = 3;
const MAX_CHANNEL = 255;

/**
 * Straight-alpha RGBA from the premultiplied BGRA of a XAML render.
 *
 * @param bgra - Premultiplied BGRA pixels.
 * @returns The same pixels, straight RGBA.
 */
export function straightRgbaOf(bgra: Uint8Array) {
  const rgba = swapRedBlue(bgra);
  for (let i = 0; i < rgba.length; i += CHANNELS) {
    const alpha = rgba[i + ALPHA] ?? MAX_CHANNEL;
    const isPartial = alpha > 0 && alpha < MAX_CHANNEL;
    if (!isPartial) {
      continue;
    }

    for (let channel = 0; channel < ALPHA; channel += 1) {
      const value = rgba[i + channel] ?? 0;
      rgba[i + channel] = Math.min(MAX_CHANNEL, Math.round(value * MAX_CHANNEL / alpha));
    }
  }

  return rgba;
}

/**
 * The preview of a file as a picture of a control the app has drawn: Svelte UI
 * becomes an Explorer preview. The control must be in a window's tree, which
 * may be a tool window placed off screen (`isToolWindow`, `activate={false}`),
 * and drawn once (after its `loaded` event and one frame).
 *
 * @param options - The control, and the codec (tests replace it).
 * @returns A `PreviewKind.IMAGE` preview of the control.
 */
export async function renderPreviewImage({ element, codec = windowsImageCodec() }: {
  element: UIElement;
  codec?: ImageCodec;
}) {
  const target = new RenderTargetBitmap();
  await target.renderAsync(element);
  const pixels = await target.getPixelsAsync();
  const image = new ImageData(new Uint8ClampedArray(straightRgbaOf(bytesOf(pixels))), target.pixelWidth, target.pixelHeight);
  const png = await codec.encode({
    image,
    type: ImageMimeType.PNG,
    quality: undefined
  });
  return {
    kind: PreviewKind.IMAGE,
    png
  };
}
