import { BackgroundLonghand, writtenImages } from "#src/css/parse/background/background-layers.js";
import { imageFileOf, isImageSet } from "#src/css/parse/background/background-image.js";
import { parseColor } from "#src/css/parse/color/colors.js";
import { colorOver, isClear } from "#src/css/parse/gradient/opaque.js";
import { GradientSpecKind, SHOWN_RESOURCE } from "#src/css/parse/gradient/shared.js";
import type { Gradient } from "#src/css/parse/gradient/shared.js";
import { PaintTarget } from "#src/css/parse/gradient/targets.js";
import { gradientXaml } from "#src/css/parse/gradient/xaml.js";
import { OUTPUT_CONTENT, OUTPUT_WRITE } from "#src/css/translate/engine/property-kit.js";
import type { GroupInput } from "#src/css/translate/engine/property-kit.js";
import type { Reader } from "#src/css/parse/syntax/reader.js";

// What the two groups of `background-image` share: which of them draws a
// background, and how one gradient becomes a Background.

const COLOR = "background-color";
const TEXT = "text";
// How `transparent` is left where no neighbor tells its color
const UNTINTED = "#00FFFFFF";
const LAYOUT_LONGHANDS = Object.values(BackgroundLonghand).filter(longhand => longhand !== BackgroundLonghand.IMAGE && longhand !== BackgroundLonghand.CLIP);
const BRUSHES_EDGE: ReadonlySet<string> = new Set(["border-box", "padding-box", TEXT]);

/** An image to lay out where a rule has none of its own. */
export const STAND_IN_IMAGE = "url(\"image.png\")";

/** Whether the image paints the text and not what is behind it. */
export function isTextClip(computed: GroupInput["computed"]) {
  return computed.get(BackgroundLonghand.CLIP)?.value.trim().toLowerCase() === TEXT;
}

/**
 * Whether a background is one gradient over the whole element, which the
 * gradient group draws alone; every other one is laid out in layers.
 */
export function isPlainGradient(computed: GroupInput["computed"]) {
  const images = writtenImages(computed.get(BackgroundLonghand.IMAGE)?.value ?? "");
  const [image = ""] = images;
  const isLaidOut = LAYOUT_LONGHANDS.some(longhand => computed.has(longhand));
  const clip = computed.get(BackgroundLonghand.CLIP)?.value.trim().toLowerCase() ?? "border-box";
  const isFile = imageFileOf(image) !== null || isImageSet(image);
  return images.length === 1 && !isLaidOut && !isFile && BRUSHES_EDGE.has(clip);
}

function withStops({ gradient, below }: {
  gradient: Gradient;
  below: string;
}) {
  function over<Stop extends { color: string }>(stops: readonly Stop[]) {
    return stops.map(stop => ({
      ...stop,
      color: colorOver({
        color: stop.color,
        below
      })
    }));
  }

  const isSized = gradient.kind === GradientSpecKind.SIZED;
  if (isSized) {
    return {
      ...gradient,
      spec: {
        ...gradient.spec,
        stops: over(gradient.spec.stops)
      }
    } satisfies Gradient;
  }

  const isConic = gradient.kind === GradientSpecKind.CONIC;
  return isConic ? {
    ...gradient,
    spec: {
      ...gradient.spec,
      stops: over(gradient.spec.stops)
    }
  } satisfies Gradient : {
    ...gradient,
    stops: over(gradient.stops)
  } satisfies Gradient;
}

function stopsOf(gradient: Gradient) {
  const isPainted = gradient.kind === GradientSpecKind.SIZED || gradient.kind === GradientSpecKind.CONIC;
  return isPainted ? gradient.spec.stops : gradient.stops;
}

// The gradient over the `background-color` of the element: a brush holds one thing, so the color goes into the stops.
function overColor({ gradient, input, reader }: {
  gradient: Gradient;
  input: GroupInput;
  reader: Reader;
}) {
  const declaration = input.computed.get(COLOR);
  const isCovered = declaration === undefined || !stopsOf(gradient).some(isClear);
  if (isCovered) {
    return gradient;
  }

  const below = parseColor(declaration.value);
  const isUnknown = below === null;
  if (isUnknown) {
    reader.warn(`${COLOR} ignored under a gradient that lets it through (a WinUI Background is one brush, and only the running app knows the color of ${declaration.value}; write the color for both to show)`);
    return gradient;
  }

  return withStops({
    gradient,
    below
  });
}

/** What draws one gradient over the element: a brush in its Style, or a write where it takes the element's size. */
export function gradientOutputs({ gradient, input, reader }: {
  gradient: Gradient;
  input: GroupInput;
  reader: Reader;
}) {
  for (const warning of gradient.warnings) {
    reader.warn(`${reader.declaration.property}: ${warning}`);
  }

  const colors = stopsOf(gradient).map(({ color }) => color);
  const isFadingBlind = colors.includes(UNTINTED) && colors.some(color => color.startsWith(SHOWN_RESOURCE));
  if (isFadingBlind) {
    reader.warn(`${reader.declaration.property}: a theme color fades to transparent through white (only the running app knows it); write the color, or a color with an alpha of 0 in place of transparent`);
  }

  const isText = isTextClip(input.computed);
  const drawn = isText ? gradient : overColor({
    gradient,
    input,
    reader
  });
  const isPainted = drawn.kind === GradientSpecKind.SIZED || drawn.kind === GradientSpecKind.CONIC;
  if (!isPainted) {
    return [{
      kind: OUTPUT_CONTENT,
      property: isText ? "Foreground" : "Background",
      xaml: gradientXaml(drawn)
    } as const];
  }

  if (isText) {
    reader.error(`${reader.declaration.property}: with background-clip: text the gradient is linear or radial and its places are percentages, which the brush of a text keeps at every size`);
    return [];
  }

  return [{
    kind: OUTPUT_WRITE,
    target: drawn.kind === GradientSpecKind.CONIC ? PaintTarget.CONIC_GRADIENT : PaintTarget.SIZED_GRADIENT,
    value: JSON.stringify(drawn.spec)
  } as const];
}
