import { parsePosition } from "./radial.ts";
import { clean, fail, GradientSpecKind, isFailure, MIDDLE, point } from "#src/css/parse/gradient/shared.js";
import type { Gradient } from "#src/css/parse/gradient/shared.js";
import type { ConicSpec } from "#src/css/parse/gradient/spec.js";
import { parseStops } from "#src/css/parse/gradient/stops.js";
import { parseAngle, parseDegrees } from "#src/css/parse/math/angles.js";
import { parsePercent, splitWords } from "#src/css/parse/math/values.js";

const FULL_TURN_DEGREES = 360;
const FULL_TURN = 2 * Math.PI;
const CENTER = {
  x: MIDDLE,
  y: MIDDLE
} as const;

// A stop of a conic gradient is an angle or a percentage of the turn.
function turnPosition(word: string) {
  const degrees = parseDegrees(word);
  const turns = degrees === null ? parsePercent(word) : degrees / FULL_TURN_DEGREES;
  const isPosition = turns !== null;
  if (!isPosition) {
    return fail(`"${word}" is not a stop position (an angle in deg or a percentage)`);
  }

  const isInRange = turns >= 0 && turns <= 1;
  return isInRange ? [{
    position: turns,
    isPixels: false
  }] : fail(`"${word}" is outside the gradient (a stop sits between 0deg and 360deg)`);
}

// `from 45deg`, `at left top`, or both, in that order.
function readConfig(words: string[]) {
  const [first = ""] = words;
  const hasFrom = first.toLowerCase() === "from";
  const radians = hasFrom ? parseAngle(words[1] ?? "") : 0;
  const isAngleMissing = radians === null;
  if (isAngleMissing) {
    return fail(`expected an angle in deg after "from", found "${words[1] ?? ""}"`);
  }

  const rest = hasFrom ? words.slice(2) : words;
  const from = clean(radians / FULL_TURN);
  const isCentered = rest.length === 0;
  if (isCentered) {
    return {
      isValid: true,
      from,
      center: CENTER
    } as const;
  }

  const [keyword = "", ...position] = rest;
  const isAt = keyword.toLowerCase() === "at" && position.length > 0;
  if (!isAt) {
    return fail(`expected "from <angle>" and "at <position>", found "${words.join(" ")}"`);
  }

  const placement = parsePosition(position);
  return isFailure(placement) ? placement : {
    isValid: true,
    from,
    center: point(placement.point)
  } as const;
}

/** The arguments of a conic gradient: drawn from the element's size, so always painted on it. */
export function parseConic({ args, isRepeating }: {
  args: string[];
  isRepeating: boolean;
}) {
  const [first = "", ...rest] = args;
  const [firstWord = ""] = splitWords(first);
  const isConfig = ["from", "at"].includes(firstWord.toLowerCase());
  const config = readConfig(isConfig ? splitWords(first) : []);
  if (isFailure(config)) {
    return config;
  }

  const stops = parseStops({
    args: isConfig ? rest : args,
    positionsOf: turnPosition
  });
  if (isFailure(stops)) {
    return stops;
  }

  const hasNoPeriod = isRepeating && stops.stops[0]?.offset === stops.stops.at(-1)?.offset;
  if (hasNoPeriod) {
    return fail("a repeating gradient needs its first and last stops at different places");
  }

  const spec: ConicSpec = {
    from: config.from,
    center: config.center,
    stops: stops.stops,
    isRepeating
  };
  const gradient: Gradient = {
    kind: GradientSpecKind.CONIC,
    spec,
    warnings: []
  };
  return {
    isValid: true,
    gradient
  } as const;
}
