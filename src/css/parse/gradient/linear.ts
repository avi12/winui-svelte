import { fail, isFailure, MAX_STOP_POSITIONS, MIDDLE, point } from "./shared.ts";
import { parseStops } from "./stops.ts";
import { parseAngle } from "#src/css/parse/angles.js";
import { splitWords } from "#src/css/parse/values.js";

const CARDINAL_TOLERANCE = 1e-9;

// `to right`, `to bottom left`: the keyword corner or side, exactly. The
// stretched unit square puts the 50% line through the two other corners, as
// CSS does for a corner.
function sideDirection(words: string[]) {
  const sides = words.slice(1).map(word => word.toLowerCase());
  const horizontal = sides.filter(side => side === "left" || side === "right");
  const vertical = sides.filter(side => side === "top" || side === "bottom");
  const isCountValid = sides.length >= 1 && sides.length <= MAX_STOP_POSITIONS;
  const isEachSideKnown = horizontal.length + vertical.length === sides.length;
  const isOnePerAxis = horizontal.length <= 1 && vertical.length <= 1;
  const isValid = isCountValid && isEachSideKnown && isOnePerAxis;
  if (!isValid) {
    return fail(`expected a direction such as "to right" or "to bottom left", found "${words.join(" ")}"`);
  }

  const isToRight = horizontal[0] === "right";
  const isToBottom = vertical[0] === "bottom";
  const hasHorizontal = horizontal.length === 1;
  const hasVertical = vertical.length === 1;
  const end = {
    x: hasHorizontal ? Number(isToRight) : MIDDLE,
    y: hasVertical ? Number(isToBottom) : MIDDLE
  };
  const start = {
    x: hasHorizontal ? Number(!isToRight) : MIDDLE,
    y: hasVertical ? Number(!isToBottom) : MIDDLE
  };
  return {
    isValid: true,
    start,
    end,
    warnings: []
  } as const;
}

// The gradient line of an angle through the middle of a square box, which is
// where CSS puts its 0% and 100%. The brush maps to the bounding box, so on
// any other box the angle stretches with it: said so in a warning.
function angleDirection({ text, radians }: {
  text: string;
  radians: number;
}) {
  const across = Math.sin(radians);
  const down = -Math.cos(radians);
  const half = (Math.abs(across) + Math.abs(down)) / 2;
  const isCardinal = Math.abs(across * down) < CARDINAL_TOLERANCE;
  return {
    isValid: true,
    start: point({
      x: MIDDLE - across * half,
      y: MIDDLE - down * half
    }),
    end: point({
      x: MIDDLE + across * half,
      y: MIDDLE + down * half
    }),
    warnings: isCardinal ? [] : [`${text} is exact on a square element only (WinUI maps a gradient to the element's size, so it skews on any other); "to bottom right" is exact on every size`]
  } as const;
}

// The first argument of linear-gradient(): null when it is a color stop, not a direction.
function linearDirection(text: string) {
  const words = splitWords(text);
  const [first = ""] = words;
  const isSide = first.toLowerCase() === "to";
  if (isSide) {
    return sideDirection(words);
  }

  const radians = words.length === 1 ? parseAngle(first) : null;
  const isAngle = radians !== null;
  if (isAngle) {
    return angleDirection({
      text: first,
      radians
    });
  }

  return null;
}

/** The arguments of a linear gradient. */
export function parseLinear(args: string[]) {
  const [first = "", ...rest] = args;
  const direction = linearDirection(first);
  const isDirectionMissing = direction === null;
  if (isDirectionMissing) {
    const stops = parseStops(args);
    return isFailure(stops) ? stops : {
      isValid: true,
      gradient: {
        kind: "linear",
        start: {
          x: MIDDLE,
          y: 0
        },
        end: {
          x: MIDDLE,
          y: 1
        },
        stops: stops.stops,
        warnings: []
      }
    } as const;
  }

  if (isFailure(direction)) {
    return direction;
  }

  const stops = parseStops(rest);
  return isFailure(stops) ? stops : {
    isValid: true,
    gradient: {
      kind: "linear",
      start: direction.start,
      end: direction.end,
      stops: stops.stops,
      warnings: direction.warnings
    }
  } as const;
}
