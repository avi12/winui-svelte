import type { ControlTemplateInput, DataTemplateInput, FontFamilyInput, GeometryInput, ImageSourceInput, ItemsPanelTemplateInput, MediaPlaybackSourceInput, ResourcesInput, ScopedStyleInput, StyleInput, UriInput } from "./input-types.ts";
import { BitmapCreateOptions, BitmapImage, FontFamily, Path, PathGeometry, projectAs, Style, SvgImageSource, Uri, XamlReader } from "#src/components/generated/bindings.js";
import { fontFamilySource } from "#src/fonts/font-spelling.js";
import { mediaSeam } from "#src/components/elements/media-seam.js";
import { isResourceRecord, isSvgBytes, isSvgUri, pathMarkup } from "#src/components/values/values.js";
import { write } from "#src/renderer/host/values/reflect.js";
import { xamlSeam } from "#src/components/xaml/xaml-seam.js";
import { styleOfClassNames } from "#src/components/convert/style-classes.js";
import { styleTarget } from "#src/components/elements/style-targets.js";
import { IMAGE_MADE_HOOK } from "#src/vite/dev/live/events.js";
import type { MadeImage } from "#src/vite/dev/live/events.js";
import { classNameOf } from "#src/renderer/host/host.js";
import { pathGeometryOf } from "./path-data.ts";

/** A URI prop as a `Uri`. */
export function uriOf(input: UriInput) {
  const isText = typeof input === "string";
  return isText ? new Uri(input) : input;
}

/** A font family prop as a `FontFamily`; a family registered with `registerFont` is spelled as its file. */
export function fontFamilyOf(input: FontFamilyInput) {
  const isText = typeof input === "string";
  return isText ? new FontFamily(fontFamilySource(input)) : input;
}

// Under the dev server (which sets the global) a saved image file is read again.
function followed<Image extends BitmapImage | SvgImageSource>({ image, uri }: {
  image: Image;
  uri: string;
}) {
  image.uriSource = new Uri(uri);
  const hooks: typeof globalThis & { [IMAGE_MADE_HOOK]?: (made: MadeImage) => void } = globalThis;
  hooks[IMAGE_MADE_HOOK]?.({
      uri,
      reload() {
        const isBitmap = image instanceof BitmapImage;
        if (isBitmap) {
          image.createOptions = BitmapCreateOptions.IgnoreImageCache;
        }

        write(image, "uriSource", null);
        image.uriSource = new Uri(uri);
      }
    });

  return image;
}

/**
 * An image source prop as an `ImageSource`; a string is the URI of an SVG image
 * when it ends in `.svg`, else of a bitmap.
 */
export function imageSourceOf(input: ImageSourceInput) {
  const isBuffer = input instanceof ArrayBuffer;
  const isBytes = isBuffer || input instanceof Uint8Array;
  if (isBytes) {
    const bytes = isBuffer ? new Uint8Array(input) : input;
    return mediaSeam().imageOfBytes({
      bytes,
      isSvg: isSvgBytes(bytes)
    });
  }

  const isSource = typeof input !== "string";
  if (isSource) {
    return input;
  }

  const isSvg = isSvgUri(input);
  if (isSvg) {
    const svg = new SvgImageSource();
    return followed({
      image: svg,
      uri: input
    });
  }

  const image = new BitmapImage();
  return followed({
    image,
    uri: input
  });
}

/** A media prop as an `IMediaPlaybackSource`; a string is a URI, opened as a `MediaSource`. */
export function mediaPlaybackSourceOf(input: MediaPlaybackSourceInput) {
  const isSource = typeof input !== "string";
  if (isSource) {
    return input;
  }

  return mediaSeam().playbackSourceOf(input);
}

/**
 * A geometry prop as a `Geometry`; a string is path data, built into a
 * geometry of its own from commands parsed once per string. Data beyond the
 * SVG grammar goes through XAML's reader, which parses it into the geometry of
 * a Path; WinUI lets a geometry belong to one owner, so it is taken from that
 * Path before it is handed on.
 */
export function geometryOf(input: GeometryInput) {
  const isGeometry = typeof input !== "string";
  if (isGeometry) {
    return input;
  }

  const built = pathGeometryOf(input);
  if (built !== null) {
    return built;
  }

  const path = projectAs(XamlReader.load(pathMarkup(input)), Path);
  const geometry = projectAs(path.data, PathGeometry);
  write(path, "data", null);
  return geometry;
}

/** A template prop given XAML text loads it as a ControlTemplate; a ControlTemplate is used as it is. */
export function controlTemplateOf(input: ControlTemplateInput) {
  const isXaml = typeof input === "string";
  return isXaml ? xamlSeam().controlTemplate(input) : input;
}

/** A template prop given XAML text loads it as a DataTemplate; a DataTemplate is used as it is. */
export function dataTemplateOf(input: DataTemplateInput) {
  const isXaml = typeof input === "string";
  return isXaml ? xamlSeam().dataTemplate(input) : input;
}

/** A panel prop given XAML text loads it as an ItemsPanelTemplate; an ItemsPanelTemplate is used as it is. */
export function itemsPanelTemplateOf(input: ItemsPanelTemplateInput) {
  const isXaml = typeof input === "string";
  return isXaml ? xamlSeam().itemsPanelTemplate(input) : input;
}

function isStyle(value: object | null): value is Style {
  return value instanceof Style;
}

/**
 * A Style prop given class names gets the Style their rules make for the
 * element the prop styles (`itemContainerStyle` of a ListView styles its
 * ListViewItems); a Style is used as it is.
 *
 * @throws {Error} When the prop's element is not known for the control, or no rule matches the classes.
 */
export function styleOf({ input, owner, property }: {
  input: StyleInput | ScopedStyleInput;
  owner: object;
  property: string;
}) {
  const [written, scope] = Array.isArray(input) ? input : [input, ""];
  const isStyleObject = typeof written !== "string";
  if (isStyleObject) {
    return written;
  }

  const classNames = `${written} ${scope}`;
  const style = styleOfClassNames({
    holder: owner,
    property,
    elementType: styleTarget({
      property,
      owner: classNameOf(owner)
    }),
    classNames
  });
  if (!isStyle(style)) {
    throw new Error(`no CSS rule matches "${written}" for ${property}: declare it in a <style> block`);
  }

  return style;
}

/**
 * A resources prop given a record makes a ResourceDictionary of it; a
 * ResourceDictionary is used as it is.
 */
export function resourcesOf(input: ResourcesInput) {
  return isResourceRecord(input) ? xamlSeam().resources(input) : input;
}
