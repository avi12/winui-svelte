import { readCenter } from "./radial.ts";
import { clean, fail, GradientSpecKind, isFailure } from "#src/css/parse/gradient/shared.js";
import type { Gradient } from "#src/css/parse/gradient/shared.js";
import type { ConicSpec } from "#src/css/parse/gradient/spec.js";
import { parseStops } from "#src/css/parse/gradient/stops.js";
import { parseAngle, parseDegrees } from "#src/css/parse/math/angles.js";
import { lengthOf, shareOf } from "#src/css/parse/paint/clip/clip-length.js";
import { CENTER } from "#src/css/parse/paint/clip/position.js";
import { splitWords } from "#src/css/parse/syntax/split.js";

const FULL_TURN_DEGREES = 360;
const FULL_TURN = 2 * Math.PI;
const FROM = "from";
const AT_POSITION = "at";

/** The place of a stop of a conic gradient: an angle or a percentage of the turn. */
export function turnPosition(word: string) {
  const degrees = parseDegrees(word);
  const turns = degrees === null ? lengthOf(word) : shareOf(degrees / FULL_TURN_DEGREES);
  const isPosition = turns !== null && turns.pixels === 0;
  return isPosition ? turns : fail(`"${word}" is not a stop position (an angle in deg or a percentage)`);
}

// `from 45deg`, `at left top`, or both, in that order.
function readConfig(words: readonly string[]) {
  const [first = "", angle = ""] = words;
  const hasFrom = first.toLowerCase() === FROM;
  const radians = hasFrom ? parseAngle(angle) : 0;
  const isAngleMissing = radians === null;
  if (isAngleMissing) {
    return fail(`expected an angle in deg after "from", found "${angle}"`);
  }

  const rest = hasFrom ? words.slice(2) : words;
  const from = clean(radians / FULL_TURN);
  const isCentered = rest.length === 0;
  if (isCentered) {
    return {
      from,
      center: CENTER
    };
  }

  const [keyword = "", ...position] = rest;
  const isAt = keyword.toLowerCase() === AT_POSITION;
  if (!isAt) {
    return fail(`expected "from <angle>" and "at <position>", found "${words.join(" ")}"`);
  }

  const center = readCenter(position);
  return isFailure(center) ? center : {
    from,
    center
  };
}

/** The arguments of a conic gradient: drawn from the element's size, so always painted on it. */
export function parseConic({ args, isRepeating }: {
  args: string[];
  isRepeating: boolean;
}) {
  const [first = "", ...rest] = args;
  const [firstWord = ""] = splitWords(first);
  const isConfig = [FROM, AT_POSITION].includes(firstWord.toLowerCase());
  const config = readConfig(isConfig ? splitWords(first) : []);
  if (isFailure(config)) {
    return config;
  }

  const stops = parseStops({
    args: isConfig ? rest : args,
    positionOf: turnPosition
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
