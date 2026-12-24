// The `object-fit` and `object-position` properties of the CSS part, apart from
// the entry (index.ts) so a window's bundle carries them only when a sheet uses
// one: the module a compiled sheet imports when it does.

import { CutSource, setCut } from "./object/element-cuts.ts";
import { ObjectFit, objectPlacement } from "#src/css/parse/paint/object-placement.js";
import { objectGroups as groupsWith } from "#src/css/translate/shape/image/object-properties.js";
import type { ObjectHost, ObjectPlacement } from "#src/css/translate/shape/image/object-properties.js";
import { projectAs } from "#winui/lifetime";
import { Image } from "#winui/microsoft/ui/xaml/controls/Image";
import { FrameworkElement } from "#winui/microsoft/ui/xaml/FrameworkElement";
import { BitmapSource } from "#winui/microsoft/ui/xaml/media/imaging/BitmapSource";
import { Stretch } from "#winui/microsoft/ui/xaml/media/Stretch";

// The size of the image file, or null before it has loaded and for an SVG, which has none.
function naturalSize(image: Image) {
  const { source } = image;
  const isUnset = source === null || source === undefined;
  if (isUnset) {
    return null;
  }

  try {
    const { pixelWidth: width, pixelHeight: height } = projectAs(source, BitmapSource);
    const isLoaded = width > 0 && height > 0;
    return isLoaded ? {
      width,
      height
    } : null;
  } catch {
    return null;
  }
}

function finite(length: number) {
  return Number.isFinite(length) ? length : null;
}

/** One image as it is placed, with the size and margin it had before. */
class PlacedImage {
  private readonly control: object;
  private readonly image: Image;
  private readonly placement: ObjectPlacement;
  private readonly box;
  private readonly margin;
  private stopListening: () => void;

  constructor({ control, placement }: {
    control: object;
    placement: ObjectPlacement;
  }) {
    this.control = control;
    this.image = projectAs(control, Image);
    this.placement = placement;
    this.box = {
      width: placement.width ?? finite(this.image.width),
      height: placement.height ?? finite(this.image.height)
    };
    this.margin = this.image.margin;
    this.stopListening = this.image.onImageOpened(() => this.arrange());
    this.arrange();
  }

  // An image with no size of its own is as large as it may be; scale-down stops it at its natural size.
  private limit(natural: {
    width: number;
    height: number;
  }) {
    const isLimited = this.placement.fit === ObjectFit.SCALE_DOWN;
    if (isLimited) {
      this.image.maxWidth = natural.width;
      this.image.maxHeight = natural.height;
    }
  }

  private arrange() {
    const { image, margin } = this;
    const { width, height } = this.box;
    const natural = naturalSize(image);
    const isUnloaded = natural === null;
    if (isUnloaded) {
      return;
    }

    const isUnsized = width === null || height === null;
    if (isUnsized) {
      this.limit(natural);
      return;
    }

    const placed = objectPlacement({
      fit: this.placement.fit,
      position: this.placement.position,
      box: {
        width,
        height
      },
      natural
    });
    image.stretch = Stretch.Fill;
    image.width = placed.width;
    image.height = placed.height;
    // The margins make up for the size, so the element takes the room of its box
    image.margin = {
      left: margin.left + placed.x,
      top: margin.top + placed.y,
      right: margin.right + width - placed.x - placed.width,
      bottom: margin.bottom + height - placed.y - placed.height
    };
    // WinUI tells nobody of the layout an opened image starts, and what follows the element reads its size
    image.updateLayout();
    setCut({
      control: this.control,
      source: CutSource.OBJECT,
      cut: {
        x: -placed.x,
        y: -placed.y,
        width,
        height
      }
    });
  }

  /** Gives the size, the margin and the stretch back to the rules, or to the attributes that set them. */
  release() {
    const { image, placement, box } = this;
    this.stopListening();
    this.stopListening = () => undefined;
    setCut({
      control: this.control,
      source: CutSource.OBJECT,
      cut: null
    });
    for (const property of [
      Image.stretchProperty,
      FrameworkElement.marginProperty,
      FrameworkElement.widthProperty,
      FrameworkElement.heightProperty,
      FrameworkElement.maxWidthProperty,
      FrameworkElement.maxHeightProperty
    ]) {
      image.clearValue(property);
    }

    // A size CSS did not give is an attribute's: clearing took it away
    if (placement.width === null && box.width !== null) {
      image.width = box.width;
    }

    if (placement.height === null && box.height !== null) {
      image.height = box.height;
    }
  }
}

const nativeObjectHost = {
  place(input) {
    const placed = new PlacedImage(input);
    return () => placed.release();
  }
} satisfies ObjectHost;

/** The group of `object-fit` and `object-position`, placing an image from the size of its file. */
export function objectGroups() {
  return groupsWith(nativeObjectHost);
}
