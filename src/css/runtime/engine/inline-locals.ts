import type { Declaration } from "#src/css/translate/types.js";
import type { RankedRule } from "#src/css/translate/engine/cascade.js";
import { computeDeclarations } from "#src/css/translate/engine/cascade.js";
import { lowerDeclarations } from "#src/css/translate/properties.js";
import { lowerOptions } from "./style-build.ts";

/** How a local value's XAML text becomes the value WinUI takes. */
export const LocalKind = {
  NUMBER: "number",
  THICKNESS: "thickness",
  CORNERS: "corners",
  COLOR: "color"
} as const;

/** How a local value's XAML text becomes the value WinUI takes. */
export type LocalKind = typeof LocalKind[keyof typeof LocalKind];

/**
 * The WinUI properties a style attribute writes straight onto the control, as
 * local values, and the CSS properties that set each: a value that changes
 * every frame then never builds a Style, which runs XAML's parser.
 */
export const LOCAL_PROPERTIES: ReadonlyMap<string, {
  kind: LocalKind;
  feeds: readonly string[];
}> = new Map([
  [
    "Width", {
      kind: LocalKind.NUMBER,
      feeds: ["width"]
    }
  ],
  [
    "Height", {
      kind: LocalKind.NUMBER,
      feeds: ["height"]
    }
  ],
  [
    "MinWidth", {
      kind: LocalKind.NUMBER,
      feeds: ["min-width"]
    }
  ],
  [
    "MinHeight", {
      kind: LocalKind.NUMBER,
      feeds: ["min-height"]
    }
  ],
  [
    "MaxWidth", {
      kind: LocalKind.NUMBER,
      feeds: ["max-width"]
    }
  ],
  [
    "MaxHeight", {
      kind: LocalKind.NUMBER,
      feeds: ["max-height"]
    }
  ],
  [
    "Opacity", {
      kind: LocalKind.NUMBER,
      feeds: ["opacity"]
    }
  ],
  [
    "Margin", {
      kind: LocalKind.THICKNESS,
      feeds: ["margin-top", "margin-right", "margin-bottom", "margin-left"]
    }
  ],
  [
    "Padding", {
      kind: LocalKind.THICKNESS,
      feeds: ["padding-top", "padding-right", "padding-bottom", "padding-left"]
    }
  ],
  [
    "Background", {
      kind: LocalKind.COLOR,
      feeds: ["background-color"]
    }
  ],
  [
    "CornerRadius", {
      kind: LocalKind.CORNERS,
      feeds: ["border-top-left-radius", "border-top-right-radius", "border-bottom-right-radius", "border-bottom-left-radius"]
    }
  ]
]);

const NUMBER = String.raw`-?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?`;

// The XAML text each kind takes as a plain literal; anything else (a resource
// reference, a keyword) stays in the Style.
const LITERALS: Readonly<Record<LocalKind, RegExp>> = {
  [LocalKind.NUMBER]: new RegExp(`^(?:${NUMBER}|NaN)$`, "iu"),
  [LocalKind.THICKNESS]: new RegExp(`^${NUMBER}(?:,${NUMBER}){3}$`, "iu"),
  [LocalKind.CORNERS]: new RegExp(`^${NUMBER}(?:,${NUMBER}){3}$`, "iu"),
  [LocalKind.COLOR]: /^#(?:[\da-f]{6}|[\da-f]{8})$/iu
};

// A transition or an animation reads the Style's values to move between them.
const MOTION = /^(?:transition|animation)/u;

const TARGET_OF = new Map([...LOCAL_PROPERTIES].flatMap(([target, { feeds }]) => feeds.map(feed => [feed, target] as const)));

// The XAML text a target's inline declarations lower to, alone; null when
// they lower to anything but one plain literal of that target.
function literalOf({ elementType, target, declarations }: {
  elementType: string;
  target: string;
  declarations: readonly Declaration[];
}) {
  const problems: string[] = [];
  const lowered = lowerDeclarations({
    computed: computeDeclarations({
      matched: [],
      inline: declarations
    }),
    options: lowerOptions({
      elementType,
      problems
    }),
    extraGroups: []
  });
  const [setter] = lowered.setters;
  const isSingleSetter = problems.length === 0 && lowered.writes.length === 0 && lowered.basedOn === null && lowered.setters.length === 1;
  const isTarget = isSingleSetter && setter?.kind === "setter" && setter.property === target;
  const kind = LOCAL_PROPERTIES.get(target)?.kind;
  const isLiteral = isTarget && kind !== undefined && LITERALS[kind].test(setter.value);
  return isLiteral ? setter.value : null;
}

/**
 * Splits a style attribute's declarations into the local values written on
 * the control (WinUI ranks a local value above a Style setter, as CSS ranks
 * inline above a class) and those left for the Style. A target stays in the
 * Style when a matched rule sets it `!important`, when a rule sets part of it
 * the attribute leaves out (`margin-top` in a class, `margin-left` inline),
 * and while a transition or animation is declared.
 */
export function splitInline({ elementType, inline, matched }: {
  elementType: string;
  inline: readonly Declaration[];
  matched: readonly RankedRule[];
}) {
  const ruled = matched.flatMap(({ rule }) => rule.declarations);
  const locals = new Map<string, string>();
  const isMoving = [...ruled, ...inline].some(({ property }) => MOTION.test(property));
  if (isMoving) {
    return {
      locals,
      styled: [...inline]
    };
  }

  const byTarget = Map.groupBy(inline.filter(({ property }) => TARGET_OF.has(property)), ({ property }) => TARGET_OF.get(property) ?? "");
  const taken = new Set<Declaration>();
  for (const [target, declarations] of byTarget) {
    const ruledFeeds = ruled.filter(({ property }) => TARGET_OF.get(property) === target);
    const isOutranked = ruledFeeds.some(({ isImportant }) => isImportant);
    const isPartial = ruledFeeds.some(({ property }) => !declarations.some(own => own.property === property));
    if (isOutranked || isPartial) {
      continue;
    }

    const literal = literalOf({
      elementType,
      target,
      declarations
    });
    if (literal === null) {
      continue;
    }

    locals.set(target, literal);
    for (const declaration of declarations) {
      taken.add(declaration);
    }
  }

  return {
    locals,
    styled: inline.filter(declaration => !taken.has(declaration))
  };
}
