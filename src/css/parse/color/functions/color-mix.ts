import { forInterpolation, HueMethod, interpolate, parseInterpolation } from "./interpolate.ts";
import type { ColorInterpolation } from "./interpolate.ts";
import { Space } from "#src/css/parse/color/spaces/color-spaces.js";
import type { Color } from "#src/css/parse/color/spaces/color-spaces.js";
import type { Resolver } from "#src/css/parse/color/read-color.js";
import { parsePercent } from "#src/css/parse/math/values.js";
import { splitCommas, splitWords } from "#src/css/parse/syntax/split.js";

const HEAD_START = /^in\s/iu;
// What `color-mix()` mixes in when it names no space.
const DEFAULT_INTERPOLATION: ColorInterpolation = {
  space: Space.OKLAB,
  method: HueMethod.SHORTER
};

interface MixPart {
  color: Color;
  /** The percentage as a fraction, or null where none is written. */
  weight: number | null;
}

// One color of a color-mix and its percentage, which may be written on either side of it.
function mixPart({ text, resolver }: {
  text: string;
  resolver: Resolver;
}) {
  const words = splitWords(text);
  const percents = words.map(parsePercent).filter(percent => percent !== null);
  const [weight = null] = percents;
  const color = resolver.color(words.filter(word => parsePercent(word) === null).join(" "));
  const isWeightValid = percents.length <= 1 && (weight === null || (weight >= 0 && weight <= 1));
  return color === null || !isWeightValid ? null : {
    color,
    weight
  } satisfies MixPart;
}

// The weights with the missing ones filled: they share what the written ones leave.
function filledWeights(parts: readonly MixPart[]) {
  let written = 0;
  for (const { weight } of parts) {
    written += weight ?? 0;
  }

  const countMissing = parts.filter(({ weight }) => weight === null).length;
  const share = Math.max(0, 1 - written) / Math.max(1, countMissing);
  return parts.map(({ weight }) => weight ?? share);
}

/** Resolves the arguments of a color-mix() call: any number of colors, in the space it names or in oklab. */
export function mixed({ body, resolver }: {
  body: string;
  resolver: Resolver;
}) {
  const args = splitCommas(body);
  const isHeadWritten = HEAD_START.test(args[0] ?? "");
  const interpolation = isHeadWritten ? parseInterpolation(args.shift() ?? "") : DEFAULT_INTERPOLATION;
  const parts = args.map(text => mixPart({
    text,
    resolver
  })).filter(part => part !== null);
  const [first, ...rest] = parts;
  const isMixable = interpolation !== null && first !== undefined && parts.length === args.length;
  if (!isMixable) {
    return null;
  }

  const [firstWeight = 0, ...weights] = filledWeights(parts);
  const { space, method } = interpolation;
  let total = firstWeight;
  let color: Color = forInterpolation({
    color: first.color,
    space
  });
  for (const [i, part] of rest.entries()) {
    const weight = weights[i] ?? 0;
    total += weight;
    color = interpolate({
      from: color,
      to: forInterpolation({
        color: part.color,
        space
      }),
      method,
      progress: total === 0 ? 0 : weight / total
    });
  }

  const isEmpty = total <= 0;
  return isEmpty ? null : {
    ...color,
    alpha: color.alpha * Math.min(1, total)
  } satisfies Color;
}
