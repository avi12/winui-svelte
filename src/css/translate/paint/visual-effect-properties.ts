import { type GroupInput, OUTPUT_WRITE, type PropertyGroup, type WriteContext } from "#src/css/translate/engine/property-kit.js";
import type { ClipShape } from "#src/css/parse/paint/clip-shapes.js";
import { FilterStepKind, parseFilterList } from "#src/css/parse/paint/filters.js";
import {
  isNoEffect,
  NO_EFFECTS,
  parseBlendMode,
  readVisualEffects,
  writeVisualEffects
} from "#src/css/parse/paint/visual-effects.js";
import type { VisualEffects } from "#src/css/parse/paint/visual-effects.js";
import { maskLayersOf, MaskLonghand } from "#src/css/parse/paint/mask/mask-longhands.js";
import { maskShorthand } from "#src/css/parse/paint/mask/mask-shorthand.js";

// `filter`, `backdrop-filter`, `mix-blend-mode`, `mask` and its longhands: the
// effect graph of one element's visual. They are one group because they make
// one graph: the build says it as one write, the window draws the element
// through it (src/win2d/element/element-visual.ts).

const FILTER = "filter";
const BACKDROP_FILTER = "backdrop-filter";
const BLEND_MODE = "mix-blend-mode";
const MASK = "mask";
const MASK_LONGHANDS = Object.values(MaskLonghand);
const EFFECTS_TARGET = "visual-effects";

/** The members the visual effect group is lowered from. */
export const VISUAL_EFFECT_MEMBERS = [FILTER, BACKDROP_FILTER, BLEND_MODE, MASK, ...MASK_LONGHANDS];

/** What a window does to an element's visual: the seam of the write handlers, so they run under `node --test`. */
export interface VisualHost {
  /** Draws the control through the effects, or without them for `NO_EFFECTS`. */
  setEffects(input: {
    control: object;
    effects: VisualEffects;
  }): void;

  /** Clips the control to the shape, or no more for null. */
  setClip(input: {
    control: object;
    shape: ClipShape | null;
  }): void;
}

function readFilter({ input, member }: {
  input: GroupInput;
  member: string;
}) {
  const reader = input.reading(member);
  const result = parseFilterList(reader.declaration.value);
  if (!result.isValid) {
    reader.error(`${member}: ${result.reason}`);
    return [];
  }

  const hasShadow = member === BACKDROP_FILTER && result.steps.some(step => step.kind === FilterStepKind.SHADOW);
  if (hasShadow) {
    reader.error(`${member}: drop-shadow() draws outside the element, where there is no backdrop to filter`);
    return [];
  }

  return [...result.steps];
}

function readBlend(input: GroupInput) {
  const reader = input.reading(BLEND_MODE);
  const result = parseBlendMode(reader.declaration.value);
  if (!result.isValid) {
    reader.error(`${BLEND_MODE}: ${result.reason}`);
    return null;
  }

  return result.mode;
}

// The longhands of a `mask` a style attribute or a directive writes, which no build expanded.
function inlineLonghands(input: GroupInput) {
  const reader = input.readers.get(MASK);
  const isUnset = reader === undefined;
  if (isUnset) {
    return [];
  }

  const result = maskShorthand(reader.declaration.value);
  if (!result.isValid) {
    reader.error(`${MASK}: ${result.reason}`);
    return [];
  }

  return [...result.values];
}

function readMask(input: GroupInput) {
  const written = MASK_LONGHANDS.flatMap(longhand => {
    const reader = input.readers.get(longhand);
    return reader === undefined ? [] : [[longhand, reader.declaration.value] as const];
  });
  const result = maskLayersOf(new Map([...inlineLonghands(input), ...written]));
  const reader = input.readers.get(result.isValid ? MaskLonghand.IMAGE : result.member) ?? input.readers.get(MASK);
  if (!result.isValid) {
    reader?.error(`${reader.declaration.property}: ${result.reason}`);
    return [];
  }

  for (const warning of result.warnings) {
    reader?.warn(`${reader.declaration.property}: ${warning}`);
  }

  return result.layers;
}

function lowerEffects(input: GroupInput) {
  function has(member: string) {
    return input.computed.has(member);
  }

  const effects = {
    filter: has(FILTER) ? readFilter({
      input,
      member: FILTER
    }) : [],
    backdrop: has(BACKDROP_FILTER) ? readFilter({
      input,
      member: BACKDROP_FILTER
    }) : [],
    blend: has(BLEND_MODE) ? readBlend(input) : null,
    mask: readMask(input)
  } satisfies VisualEffects;
  return isNoEffect(effects) ? [] : [{
    kind: OUTPUT_WRITE,
    target: EFFECTS_TARGET,
    value: writeVisualEffects(effects)
  } as const];
}

function draw({ host, context }: {
  host: VisualHost;
  context: WriteContext;
}) {
  host.setEffects({
    control: context.control,
    effects: readVisualEffects(context.value)
  });
  return () => host.setEffects({
    control: context.control,
    effects: NO_EFFECTS
  });
}

/**
 * The property group of `filter`, `backdrop-filter`, `mix-blend-mode` and the
 * masks. Apart from the built-in groups, so a window whose sheets
 * use none carries none of it (and none of Win2D). `host` is what draws the
 * effects: the window's is `winui-svelte/css/filter`'s; the build needs none.
 */
export function visualEffectGroups(host?: VisualHost) {
  return [{
    members: VISUAL_EFFECT_MEMBERS,
    lower: lowerEffects,
    writes: {
      [EFFECTS_TARGET]: context => host === undefined ? null : draw({
        host,
        context
      })
    }
  }] satisfies PropertyGroup[];
}
