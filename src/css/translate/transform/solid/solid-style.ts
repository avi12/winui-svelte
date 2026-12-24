import type { ImplicitSteps } from "./implicit-steps.ts";
import type { SolidPlacement } from "./solid-placement.ts";
import { parseSolidList } from "./solid-list.ts";
import { parsePerspective, readRotate, readScale, readTranslate } from "./solid-steps.ts";
import type { GroupInput } from "#src/css/translate/engine/property-kit.js";
import { parsePosition, parseTransformOrigin } from "#src/css/translate/transform/transform-origin-properties.js";
import { DEFAULT_ORIGIN } from "#src/css/translate/transform/transform-origin.js";
import type { Declaration, Rule } from "#src/css/translate/types.js";

// Everything the rules say of an element's transforms, read as one: whether it
// needs the third dimension or the element's size, and its parts.

/** The properties an element's transforms are read from. */
export const SolidMember = {
  TRANSFORM: "transform",
  TRANSLATE: "translate",
  ROTATE: "rotate",
  SCALE: "scale",
  ORIGIN: "transform-origin",
  PERSPECTIVE: "perspective",
  PERSPECTIVE_ORIGIN: "perspective-origin",
  BACKFACE: "backface-visibility"
} as const;

/** The `backface-visibility` that hides an element turned away. */
export const HIDDEN = "hidden";
const VISIBLE = "visible";
/** The keyword that leaves a transform property at rest. */
const NONE = "none";

/** The properties only this module reads. */
export const SOLID_MEMBERS = [SolidMember.PERSPECTIVE, SolidMember.PERSPECTIVE_ORIGIN, SolidMember.BACKFACE] as const;

const SOLID_LIST = /(?:translate(?:3d|z)|scale(?:3d|z)|rotate(?:3d|x|y)|matrix3d|perspective)\(|%/iu;

/** What is written of a member, in lower case; null where it is not, or `none`. */
export function valueOf({ values, member }: {
  values: ReadonlyMap<string, Pick<Declaration, "value">>;
  member: string;
}) {
  const value = values.get(member)?.value.trim().toLowerCase() ?? NONE;
  return value === NONE ? null : value;
}

/** Whether what the rules say of an element is this module's to lower. */
export function isSolid(values: ReadonlyMap<string, Pick<Declaration, "value">>) {
  function written(member: string) {
    return valueOf({
      values,
      member
    });
  }

  const list = written(SolidMember.TRANSFORM);
  const isListSolid = list !== null && SOLID_LIST.test(list);
  // WinUI refuses a RenderTransform beside Scale and Rotation, so the list becomes a matrix there
  const isMixed = list !== null && (written(SolidMember.SCALE) !== null || written(SolidMember.ROTATE) !== null);
  const isAxisNamed = (written(SolidMember.ROTATE) ?? "").includes(" ");
  const isSized = (written(SolidMember.TRANSLATE) ?? "").includes("%");
  const isStaged = written(SolidMember.PERSPECTIVE) !== null || written(SolidMember.BACKFACE) === HIDDEN;
  return isListSolid || isMixed || isAxisNamed || isSized || isStaged;
}

/** Whether a rule needs this module. */
export function usesSolidTransforms(rule: Rule) {
  const hasOwnMember = rule.declarations.some(({ property }) => SOLID_MEMBERS.some(member => member === property));
  return hasOwnMember || isSolid(new Map(rule.declarations.map(declaration => [declaration.property, declaration])));
}

// A property's value read by `parse`; null where it is not written or `none`, undefined after an error.
function readMember<Value>({ input, member, what, parse }: {
  input: GroupInput;
  member: string;
  what: string;
  parse(words: readonly string[]): Value | null;
}) {
  const isUnwritten = valueOf({
    values: input.computed,
    member
  }) === null;
  if (isUnwritten) {
    return null;
  }

  const reader = input.reading(member);
  const value = parse(reader.words);
  const isUnreadable = value === null;
  if (isUnreadable) {
    reader.expected(what);
    return undefined;
  }

  return value;
}

/** `perspective` and its origin; null for none, undefined after an error. */
export function readPerspective(input: GroupInput) {
  const distance = readMember({
    input,
    member: SolidMember.PERSPECTIVE,
    what: "none or a distance in px",
    parse: ([word = "", ...rest]) => rest.length === 0 ? parsePerspective(word) : null
  });
  const origin = readMember({
    input,
    member: SolidMember.PERSPECTIVE_ORIGIN,
    what: "one or two positions (left, center, 25%, 12px...)",
    parse: parsePosition
  });
  const isFailed = distance === undefined || origin === undefined;
  if (isFailed) {
    return undefined;
  }

  const isFlat = distance === null || distance.distance === null;
  return isFlat ? null : {
    distance: distance.distance,
    origin: origin ?? DEFAULT_ORIGIN
  };
}

function readList(input: GroupInput) {
  const isUnwritten = !input.computed.has(SolidMember.TRANSFORM);
  if (isUnwritten) {
    return [];
  }

  const reader = input.reading(SolidMember.TRANSFORM);
  const list = parseSolidList(reader.declaration.value);
  if (list.isValid) {
    return list.steps;
  }

  reader.error(`${SolidMember.TRANSFORM}: ${list.problem}`);
  return undefined;
}

/** `hidden`, `visible` (which is how WinUI draws), or undefined after an error. */
export function readBackface(input: GroupInput) {
  const isUnwritten = !input.computed.has(SolidMember.BACKFACE);
  if (isUnwritten) {
    return VISIBLE;
  }

  return input.reading(SolidMember.BACKFACE).keyword({
    token: input.reading(SolidMember.BACKFACE).declaration.value.trim(),
    choices: new Map([[HIDDEN, HIDDEN], [VISIBLE, VISIBLE]])
  }) ?? undefined;
}

/** Everything the rules say of an element's transforms. */
export interface SolidStyle extends ImplicitSteps, SolidPlacement {
  readonly backface: string;
}

/** Reads the transforms of an element, or null after an error. */
export function readStyle(input: GroupInput) {
  const translate = readMember({
    input,
    member: SolidMember.TRANSLATE,
    what: "none, or one to three lengths in px (the first two may be percentages)",
    parse: readTranslate
  });
  const rotate = readMember({
    input,
    member: SolidMember.ROTATE,
    what: "none, an angle in deg, or an axis (x, y, z or three numbers) and an angle in deg",
    parse: readRotate
  });
  const scale = readMember({
    input,
    member: SolidMember.SCALE,
    what: "none, or one to three numbers or percentages",
    parse: readScale
  });
  const steps = readList(input);
  const perspective = readPerspective(input);
  const origin = input.computed.has(SolidMember.ORIGIN) ? parseTransformOrigin(input.reading(SolidMember.ORIGIN)) ?? undefined : DEFAULT_ORIGIN;
  const backface = readBackface(input);
  const isRead = translate !== undefined && rotate !== undefined && scale !== undefined && steps !== undefined;
  const isStaged = perspective !== undefined && origin !== undefined && backface !== undefined;
  return isRead && isStaged ? {
    translate,
    rotate,
    scale,
    steps,
    perspective,
    origin,
    backface
  } satisfies SolidStyle : null;
}
