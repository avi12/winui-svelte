import type { TransitionEntry } from "./transition-list.ts";
import { TRANSITION, TransitionMember } from "./transition-list.ts";
import { easedProgress } from "#src/css/translate/animation/eased-progress.js";
import { LINEAR, parseEasing } from "#src/css/translate/animation/easing.js";
import type { PropertyGroup, WriteContext } from "#src/css/translate/engine/property-kit.js";
import { isDrawnOnVisual } from "#src/css/translate/engine/visual-members.js";
import { OUTPUT_WRITE } from "#src/css/translate/engine/property-kit.js";
import type { Rule } from "#src/css/translate/types.js";
import { readMember } from "#src/css/runtime/native-members.js";
import type { NativeValue } from "#src/winrt/native-value.js";

// A transition of `translate`, `scale`, `rotate` or `transform` with a timing
// function or a delay. WinUI's implicit transitions of UIElement's Translation,
// Scale and Rotation take a duration only, so a change of one of them is run by
// a Composition key frame animation instead, from where the property is now to
// where the rules have put it.

/** A property of UIElement, and the write that eases it. */
export const EASED_PROPERTIES = [
  {
    target: "TranslationTransition",
    write: "eased-translation",
    member: "translation"
  },
  {
    target: "ScaleTransition",
    write: "eased-scale",
    member: "scale"
  },
  {
    target: "RotationTransition",
    write: "eased-rotation",
    member: "rotation"
  }
] as const;

/** The value of an eased property: its numbers in order, three or (for the rotation) one. */
export type EasedValue = readonly number[];

/** How a change is eased. */
export interface EasedTiming {
  readonly durationMs: number;
  readonly delayMs: number;
  readonly easing: string;
}

/** What a window does to ease a property: the seam of the write handlers, so they run under `node --test`. */
export interface EasingHost {
  /** Runs a property of the control from one value to another; the property then keeps the last. */
  run(input: {
    control: object;
    /** `translation`, `scale` or `rotation`. */
    member: string;
    from: EasedValue;
    to: EasedValue;
    timing: EasedTiming;
  }): void;
}

const DEFAULT_EASING = "ease";
const NO_DELAY = "0s";
const UNWRITTEN_TIMING = "auto";
const EVERY = "all";
const TRANSFORMS = /(?:^|[\s,])(?:all|transform|translate|scale|rotate)(?=[\s,]|$)/iu;
const EASED = /ease|linear|cubic-bezier|step|(?:s\s[^,]*\d+m?s)/iu;
const EQUAL_WITHIN = 0.001;
const SEPARATOR = " ";

const provided = { isEased: false };

/** Whether a sheet has the module that eases UIElement's properties. */
export function areTransformsEased() {
  return provided.isEased;
}

/**
 * Whether a rule needs this module: it eases a transform, or transitions one
 * in a sheet that draws through composition visuals, where WinUI's own
 * transitions are refused.
 */
export function usesEasedTransforms({ rule, sheet }: {
  rule: Rule;
  sheet: readonly Rule[];
}) {
  function valueOf(property: string) {
    return rule.declarations.findLast(declaration => declaration.property === property)?.value.trim() ?? null;
  }

  const written = valueOf(TRANSITION);
  const isWrittenEased = written !== null && TRANSFORMS.test(written) && EASED.test(written);
  const timings = (valueOf(TransitionMember.TIMING) ?? UNWRITTEN_TIMING).split(/,(?![^(]*\))/u).map(item => item.trim());
  const delays = (valueOf(TransitionMember.DELAY) ?? NO_DELAY).split(",").map(item => item.trim());
  const isEased = timings.some(timing => timing !== UNWRITTEN_TIMING) || delays.some(delay => Number.parseFloat(delay) !== 0);
  const isTiming = written !== null || Object.values(TransitionMember).some(member => valueOf(member) !== null);
  const isTransformed = TRANSFORMS.test(written ?? valueOf(TransitionMember.PROPERTY) ?? EVERY);
  const isOnVisual = isTiming && isTransformed && sheet.some(({ declarations }) => declarations.some(isDrawnOnVisual));
  return isOnVisual || isWrittenEased || (isEased && TRANSFORMS.test(valueOf(TransitionMember.PROPERTY) ?? EVERY));
}

/** The writes that ease what WinUI's own transitions of these targets would run at one pace. */
export function easedOutputs({ entry, targets }: {
  entry: TransitionEntry;
  targets: readonly string[];
}) {
  return EASED_PROPERTIES.filter(({ target }) => targets.includes(target)).map(({ write }) => ({
    kind: OUTPUT_WRITE,
    target: write,
    value: [entry.durationMs, entry.delayMs, entry.easing ?? DEFAULT_EASING].join(SEPARATOR)
  } as const));
}

function readTiming(value: string) {
  const [durationMs = "0", delayMs = "0", ...easing] = value.split(SEPARATOR);
  return {
    durationMs: Number(durationMs),
    delayMs: Number(delayMs),
    easing: easing.join(SEPARATOR)
  } satisfies EasedTiming;
}

/** A change under way: it started from a value at a time. */
interface Change {
  readonly from: EasedValue;
  readonly to: EasedValue;
  readonly startedAt: number;
  readonly timing: EasedTiming;
}

function numbersOf(value: NativeValue) {
  const isVector = typeof value === "object" && value !== null;
  return isVector ? ["x", "y", "z"].map(key => Number(
                                                 readMember({
    target: value,
    key
  }) ?? 0
                                               )) : [Number(value ?? 0)];
}

function isSame({ first, second }: {
  first: EasedValue;
  second: EasedValue;
}) {
  return first.every((value, i) => Math.abs(value - (second[i] ?? 0)) < EQUAL_WITHIN);
}

// Where a change has the property at a moment: between its two values while it runs.
function valueAt({ change: { from, to, startedAt, timing }, now }: {
  change: Change;
  now: number;
}) {
  const time = Math.min(1, Math.max(0, (now - startedAt - timing.delayMs) / Math.max(timing.durationMs, 1)));
  const progress = easedProgress({
    easing: parseEasing(timing.easing) ?? LINEAR,
    progress: time
  });
  return from.map((value, i) => value + ((to[i] ?? value) - value) * progress);
}

// The last change of each property of a control.
const changes = new WeakMap<object, Map<string, Change>>();

function changesOf(control: object) {
  const known = changes.get(control) ?? new Map<string, Change>();
  changes.set(control, known);
  return known;
}

// Eases the property once every write of the rules has been applied: it is then where the rules put it.
function easeChange({ context: { native, control, value }, host, member }: {
  context: WriteContext;
  host: EasingHost;
  member: string;
}) {
  let isDropped = false;
  queueMicrotask(() => {
    if (isDropped) {
      return;
    }

    const to = numbersOf(
      native.read({
        control,
        property: member
      })
    );
    const known = changesOf(control);
    const last = known.get(member);
    const now = performance.now();
    const from = last === undefined ? to : valueAt({
      change: last,
      now
    });
    const timing = readTiming(value);
    known.set(member, {
      from,
      to,
      startedAt: now,
      timing
    });
    const isUnchanged = isSame({
      first: from,
      second: to
    });
    if (!isUnchanged) {
      host.run({
        control,
        member,
        from,
        to,
        timing
      });
    }
  });
  return () => {
    isDropped = true;
  };
}

/** The handlers that ease UIElement's Translation, Scale and Rotation. `host` is a window's; the build needs none. */
export function easedTransitionGroups(host?: EasingHost) {
  provided.isEased = true;
  return [{
    members: [],
    lower: () => [],
    writes: Object.fromEntries(
              EASED_PROPERTIES.map(({ write, member }) => [write, (context: WriteContext) => host === undefined ? null : easeChange({
      context,
      host,
      member
    })])
            )
  }] satisfies PropertyGroup[];
}
