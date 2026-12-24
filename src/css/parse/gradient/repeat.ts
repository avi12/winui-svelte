import { clean, fail, GradientSpecKind } from "./shared.ts";
import type { BrushGradient, GradientPoint, GradientStop } from "./shared.ts";

// A repeating gradient is a brush that covers one period and repeats it
// (SpreadMethod="Repeat"). A linear one moves its ends to the first and last
// stop; a radial one always starts at its center, so its stops are rolled over
// to a period that starts there.

const HEX_RADIX = 16;
const CHANNEL_DIGITS = 2;
const ARGB_DIGITS = 8;
const OPAQUE = "FF";
// Below this, two places along a gradient (rounded to four digits) are the same.
const SAME_PLACE = 1e-6;

/** The alpha, red, green and blue of a XAML color. */
export function channelsOf(color: string) {
  const digits = color.slice(1).padStart(ARGB_DIGITS, OPAQUE);
  return Array.from({ length: ARGB_DIGITS / CHANNEL_DIGITS }, (_, i) => Number.parseInt(digits.slice(i * CHANNEL_DIGITS, (i + 1) * CHANNEL_DIGITS), HEX_RADIX));
}

function mix({ from, to, share }: {
  from: GradientStop;
  to: GradientStop;
  share: number;
}) {
  const ends = channelsOf(to.color);
  const channels = channelsOf(from.color).map((channel, i) => Math.round(channel + ((ends[i] ?? channel) - channel) * share));
  const hex = channels.map(channel => channel.toString(HEX_RADIX).padStart(CHANNEL_DIGITS, "0")).join("").toUpperCase();
  // As parseColor spells them: an opaque color has no alpha pair.
  return `#${hex.startsWith(OPAQUE) ? hex.slice(CHANNEL_DIGITS) : hex}`;
}

// The color just before (`isEnd`) or just after a place, which differ at a hard stop.
function colorAt({ stops, offset, isEnd }: {
  stops: readonly GradientStop[];
  offset: number;
  isEnd: boolean;
}) {
  const iNext = isEnd
    ? stops.findIndex(stop => stop.offset >= offset - SAME_PLACE)
    : stops.findLastIndex(stop => stop.offset <= offset + SAME_PLACE) + 1;
  const from = stops[Math.max(0, iNext - 1)];
  const to = stops[iNext] ?? from;
  const isOutside = from === undefined || to === undefined;
  if (isOutside) {
    return "";
  }

  const width = to.offset - from.offset;
  const share = width > SAME_PLACE ? (offset - from.offset) / width : Number(isEnd);
  return mix({
    from,
    to,
    share: Math.min(1, Math.max(0, share))
  });
}

// The stops of one period that starts at the gradient's center, from 0 to 1.
function rolled({ stops, first, period }: {
  stops: readonly GradientStop[];
  first: number;
  period: number;
}) {
  const relative = stops.map(({ color, offset }) => ({
    color,
    offset: offset - first
  }));
  const remainder = first % period;
  const isAligned = remainder < SAME_PLACE || period - remainder < SAME_PLACE;
  const shift = isAligned ? 0 : remainder;
  const moved = relative.map(({ color, offset }) => ({
    color,
    offset: offset + shift
  }));
  const wrapped = moved.filter(stop => stop.offset > period + SAME_PLACE).map(({ color, offset }) => ({
    color,
    offset: offset - period
  }));
  const kept = moved.filter(stop => stop.offset <= period + SAME_PLACE);
  const seam = period - shift;
  const opening = isAligned ? [] : [{
    color: colorAt({
      stops: relative,
      offset: seam,
      isEnd: false
    }),
    offset: 0
  }];
  const closing = isAligned ? [] : [{
    color: colorAt({
      stops: relative,
      offset: seam,
      isEnd: true
    }),
    offset: period
  }];
  return [...opening, ...wrapped, ...kept, ...closing].map(({ color, offset }) => ({
    color,
    offset: clean(offset / period)
  }));
}

/** The place a share of the way from one point to another. */
function along({ from, to, share }: {
  from: GradientPoint;
  to: GradientPoint;
  share: number;
}) {
  return {
    x: clean(from.x + (to.x - from.x) * share),
    y: clean(from.y + (to.y - from.y) * share)
  };
}

// A radial gradient starts at its center: what lies before it is not drawn.
function fromCenter(stops: readonly GradientStop[]) {
  const isBefore = (stops[0]?.offset ?? 0) < 0;
  return isBefore ? [{
    color: colorAt({
      stops,
      offset: 0,
      isEnd: false
    }),
    offset: 0
  }, ...stops.filter(({ offset }) => offset > 0)] : stops;
}

/**
 * A gradient with a stop before 0% or past 100%: its line (or its radii) is
 * stretched to the stop, so that every offset stays between 0 and 1.
 */
export function withinSpan(gradient: BrushGradient) {
  const isLinear = gradient.kind === GradientSpecKind.LINEAR;
  const stops = isLinear ? gradient.stops : fromCenter(gradient.stops);
  const first = Math.min(0, stops[0]?.offset ?? 0);
  const last = Math.max(1, stops.at(-1)?.offset ?? 1);
  const isWithin = first === 0 && last === 1 && stops === gradient.stops;
  if (isWithin) {
    return gradient;
  }

  const placed = stops.map(({ color, offset }) => ({
    color,
    offset: clean((offset - first) / (last - first))
  }));
  const stretched: BrushGradient = isLinear ? {
    ...gradient,
    start: along({
      from: gradient.start,
      to: gradient.end,
      share: first
    }),
    end: along({
      from: gradient.start,
      to: gradient.end,
      share: last
    }),
    stops: placed
  } : {
    ...gradient,
    radiusX: clean(gradient.radiusX * last),
    radiusY: clean(gradient.radiusY * last),
    stops: placed
  };
  return stretched;
}

/**
 * The gradient that repeats the span between its first and last stops, or the
 * reason there is no span to repeat.
 */
export function repeating(gradient: BrushGradient) {
  const first = gradient.stops[0]?.offset ?? 0;
  const last = gradient.stops.at(-1)?.offset ?? 1;
  const period = last - first;
  const hasNoPeriod = period <= SAME_PLACE;
  if (hasNoPeriod) {
    return fail("a repeating gradient needs its first and last stops at different places");
  }

  const isLinear = gradient.kind === GradientSpecKind.LINEAR;
  const repeated: BrushGradient = isLinear ? {
    ...gradient,
    start: along({
      from: gradient.start,
      to: gradient.end,
      share: first
    }),
    end: along({
      from: gradient.start,
      to: gradient.end,
      share: last
    }),
    stops: gradient.stops.map(({ color, offset }) => ({
      color,
      offset: clean((offset - first) / period)
    })),
    spread: "Repeat"
  } : {
    ...gradient,
    radiusX: clean(gradient.radiusX * period),
    radiusY: clean(gradient.radiusY * period),
    stops: rolled({
      stops: gradient.stops,
      first,
      period
    }),
    spread: "Repeat"
  };
  return {
    isValid: true,
    gradient: repeated
  } as const;
}
