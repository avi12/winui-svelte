import { PreviewKind } from "./preview-handler.ts";
import { straightRgbaOf } from "./straight-rgba.ts";
import { windowsImageCodec } from "#src/web-apis/images/image-codec-windows.js";
import { ImageMimeType } from "#src/web-apis/images/image-types.js";
import type { ImageCodec } from "#src/web-apis/images/image-types.js";
import { ImageData } from "#src/win2d/context-2d/content/image-data.js";
import { bytesOf } from "#src/winrt/winrt-buffers.js";
import type { UIElement } from "#winui/microsoft/ui/xaml/UIElement";
import { RenderTargetBitmap } from "#winui/microsoft/ui/xaml/media/imaging/RenderTargetBitmap";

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
