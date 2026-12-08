import { ContextShapes } from "#src/win2d/context-2d/context/context-shapes.js";
import { bitmapOf, isFiniteList, SMOOTHING } from "#src/win2d/context-2d/context/context-values.js";
import type { ImageSource } from "#src/win2d/context-2d/context/context-values.js";
import { CanvasImageInterpolation } from "#winui/microsoft/graphics/canvas/CanvasImageInterpolation";
import type { Rectangle } from "#src/win2d/context-2d/content/image-plan.js";
import { planImage } from "#src/win2d/context-2d/content/image-plan.js";
import type { CanvasBitmap } from "#winui/microsoft/graphics/canvas/CanvasBitmap";
import { createRenderTarget } from "#src/win2d/canvas/resources.js";
import { ImageData, readImageData, writeImageData } from "#src/win2d/context-2d/content/image-data.js";

export { type ImageSource, type TextMetrics, type TransformMatrix } from "#src/win2d/context-2d/context/context-values.js";
/**
 * The drawing context of a canvas: the HTML Canvas 2D API, drawing with Win2D.
 * Get it from `canvas.getContext("2d")`. The documentation lists what is and is
 * not supported.
 *
 * Its methods are positional like the platform's, so a library written for a
 * browser canvas calls them unchanged.
 */
export class Context2D extends ContextShapes {
  // Images

  /**
   * Draws an image: at a point, scaled into a rectangle, or a part of it scaled
   * into a rectangle (three, five or nine arguments, as the platform's drawImage).
   *
   * @throws {RangeError} when the number of arguments is not three, five or nine
   */
  drawImage(
    image: ImageSource,
    first: number,
    second: number,
    third?: number,
    fourth?: number,
    fifth?: number,
    sixth?: number,
    seventh?: number,
    eighth?: number
  ) {
    const bitmap = bitmapOf(image);
    const { width, height } = bitmap.sizeInPixels;
    const copy = planImage({
      image: {
        x: 0,
        y: 0,
        width,
        height
      },
      numbers: [first, second, third, fourth, fifth, sixth, seventh, eighth]
    });
    const isDrawable = copy !== undefined;
    if (isDrawable) {
      this.paintBitmap({
        bitmap,
        ...copy
      });
    }
  }

  private get interpolation() {
    const { isSmoothing, smoothingQuality } = this.state;
    if (!isSmoothing) {
      return CanvasImageInterpolation.NearestNeighbor;
    }

    return SMOOTHING.get(smoothingQuality) ?? CanvasImageInterpolation.Linear;
  }

  private paintBitmap({ bitmap, source, destination }: {
    bitmap: CanvasBitmap;
    source: Rectangle;
    destination: Rectangle;
  }) {
    const matrix = this.state.matrix;
    const interpolation = this.interpolation;
    const isOwnPixels = this.surface.owns(bitmap);
    // Direct2D cannot draw a surface onto itself: a copy stands in.
    const picture = isOwnPixels ? this.snapshot() : bitmap;
    const dipsPerPixel = picture.convertPixelsToDips(1);
    this.emit({
      render: session => {
        session.transform = matrix;
        session.drawImageToRectWithSourceRectAndOpacityAndInterpolation(picture, destination, {
          x: source.x * dipsPerPixel,
          y: source.y * dipsPerPixel,
          width: source.width * dipsPerPixel,
          height: source.height * dipsPerPixel
        }, this.state.globalAlpha, interpolation);
      }
    });

    if (isOwnPixels) {
      picture.close();
    }
  }

  private snapshot() {
    const target = this.surface.target;
    const { width, height } = target.sizeInPixels;
    const copy = createRenderTarget({
      creator: this.surface.device,
      width,
      height
    });
    copy.copyPixelsFromBitmap(target);
    return copy;
  }

  // Pixels

  /**
   * A blank image of a size, or one of the same size as another.
   *
   * @throws {RangeError} when a size is not a positive integer
   */
  createImageData(sizeOrImage: number | ImageData, height?: number) {
    const isImage = sizeOrImage instanceof ImageData;
    return isImage ? new ImageData(sizeOrImage.width, sizeOrImage.height) : new ImageData(sizeOrImage, height ?? 0);
  }

  /**
   * The pixels of a rectangle as RGBA bytes (not premultiplied); outside the
   * canvas they are transparent black.
   *
   * @throws {RangeError} when the size is zero or not an integer
   */
  getImageData(x: number, y: number, width: number, height: number) {
    return readImageData({
      surface: this.surface,
      x: Math.trunc(x),
      y: Math.trunc(y),
      width: Math.abs(Math.trunc(width)),
      height: Math.abs(Math.trunc(height))
    });
  }

  /**
   * Writes pixels (or the part named by the dirty rectangle) at a point,
   * ignoring transform, clip, alpha and compositing.
   */
  putImageData(
    image: ImageData,
    x: number,
    y: number,
    dirtyX = 0,
    dirtyY = 0,
    dirtyWidth = image.width,
    dirtyHeight = image.height
  ) {
    const left = Math.max(0, Math.min(dirtyX, dirtyX + dirtyWidth));
    const top = Math.max(0, Math.min(dirtyY, dirtyY + dirtyHeight));
    const right = Math.min(image.width, Math.max(dirtyX, dirtyX + dirtyWidth));
    const bottom = Math.min(image.height, Math.max(dirtyY, dirtyY + dirtyHeight));
    const isFiniteBox = isFiniteList([x, y, dirtyX, dirtyY, dirtyWidth, dirtyHeight]);
    if (!isFiniteBox) {
      return;
    }

    writeImageData({
      surface: this.surface,
      image,
      x: Math.trunc(x),
      y: Math.trunc(y),
      dirty: {
        x: left,
        y: top,
        width: right - left,
        height: bottom - top
      }
    });
  }

  /** Does nothing: there is no focus ring to draw. */
  drawFocusIfNeeded() {
    // The platform draws a ring around a focused element; there is no element here.
  }
}
