import { GradientSpecKind } from "#src/css/parse/gradient/shared.js";
import type { BrushGradient } from "#src/css/parse/gradient/shared.js";
import { parseGradient } from "#src/css/parse/paint/gradients.js";
import { MaskSourceKind } from "./mask-schema.ts";
import type { MaskSource } from "./mask-schema.ts";

// The image of one mask layer: a gradient or a url().

const URL_IMAGE = /^url\(\s*(["']?)(.*?)\1\s*\)$/isu;
const FRAGMENT = "#";

function failure(reason: string) {
  return {
    isValid: false,
    reason
  } as const;
}

function taken({ source, warnings = [] }: {
  source: MaskSource;
  warnings?: readonly string[];
}) {
  return {
    isValid: true,
    source,
    warnings
  } as const;
}

function brushSource(gradient: BrushGradient) {
  const terms = {
    stops: gradient.stops.map(({ color, offset }) => ({
      color,
      offset
    })),
    ...gradient.spread !== undefined && {
       isRepeating: true 
    },
    ...gradient.mapping !== undefined && {
       isAbsolute: true 
    }
  };
  return {
    kind: MaskSourceKind.GRADIENT,
    gradient: gradient.kind === GradientSpecKind.LINEAR ? {
      kind: gradient.kind,
      start: gradient.start,
      end: gradient.end,
      ...terms
    } : {
      kind: gradient.kind,
      center: gradient.center,
      radiusX: gradient.radiusX,
      radiusY: gradient.radiusY,
      ...terms
    }
  } satisfies MaskSource;
}

/**
 * One image of `mask-image`: a `linear-gradient()` or a `radial-gradient()`,
 * repeating or not, or a `url()` of an image file; `reason` for anything else.
 */
export function maskSourceOf(text: string) {
  const url = URL_IMAGE.exec(text)?.[2];
  const isElement = url?.startsWith(FRAGMENT) === true;
  if (isElement) {
    return failure("url() names an SVG <mask>, which WinUI has no element for; name an image file, or write a gradient");
  }

  const isImage = url !== undefined;
  if (isImage) {
    return taken({
      source: {
        kind: MaskSourceKind.IMAGE,
        url
      }
    });
  }

  const result = parseGradient(text);
  if (!result.isValid) {
    return failure(result.reason);
  }

  const { gradient } = result;
  const isConic = gradient.kind === GradientSpecKind.CONIC;
  if (isConic) {
    return failure("conic-gradient cannot be a mask (a mask is a linear or radial gradient, or a url())");
  }

  const isSized = gradient.kind === GradientSpecKind.SIZED;
  return taken({
    source: isSized ? {
      kind: MaskSourceKind.SIZED,
      spec: JSON.stringify(gradient.spec)
    } : brushSource(gradient),
    warnings: gradient.warnings
  });
}
