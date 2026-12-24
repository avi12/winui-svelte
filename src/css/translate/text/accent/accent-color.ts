import { parseColor } from "#src/css/parse/color/colors.js";
import { replaceLightDark } from "#src/css/parse/color/light-dark.js";
import { resolveModernColors } from "#src/css/parse/color/modern-colors.js";
import type { AtRuleBlock, RuleBlock } from "#src/css/parse/syntax/parser.js";
import { BlockKind } from "#src/css/parse/syntax/parser.js";
import { longhand } from "#src/css/translate/shorthand/shorthands.js";
import type { Declaration } from "#src/css/translate/types.js";

// `accent-color` as what WinUI's templates read an accent from: the accent
// brushes of the element's own resources, which the controls inside it see too.
// A control's hover and press are the accent let through a little, as WinUI's
// own are, and what is drawn on it is black or white, whichever shows. It is
// said for the light and the dark theme, so high contrast keeps the user's colors.

const ACCENT_COLOR = "accent-color";
const COLOR = "color";
const CURRENT_COLOR = "currentcolor";
const AUTO = "auto";
const NESTING_SELECTOR = "&";
const FUNCTIONAL_PSEUDO_CLASS = /:(?:where|is|not)\(/gu;
const STATE_MARK = ":";
const PLACEHOLDER = "--accent";

const Scheme = {
  LIGHT: "light",
  DARK: "dark"
} as const;

type Scheme = (typeof Scheme)[keyof typeof Scheme];

// The share of the accent WinUI's brushes keep while a control is hovered or pressed, and of the text on it.
const HOVERED = 0.9;
const PRESSED = 0.8;
const PRESSED_TEXT = 0.7;

function faded({ color, share }: {
  color: string;
  share: number;
}) {
  return `rgb(from ${color} r g b / ${share})`;
}

// The custom properties of WinUI's accent resources for one color; one only the running app knows is the same in every state.
function resourcesOf(color: string) {
  const isKnown = parseColor(resolveModernColors({ value: color })) !== null;
  const onAccent = `contrast-color(${color})`;
  return isKnown ? [
    ["--accent-fill-color-default", color],
    ["--accent-fill-color-secondary", faded({
      color,
      share: HOVERED
    })],
    ["--accent-fill-color-tertiary", faded({
      color,
      share: PRESSED
    })],
    ["--text-on-accent-fill-color-primary", onAccent],
    ["--text-on-accent-fill-color-secondary", faded({
      color: onAccent,
      share: PRESSED_TEXT
    })]
  ] as const : [
    ["--accent-fill-color-default", color],
    ["--accent-fill-color-secondary", color],
    ["--accent-fill-color-tertiary", color]
  ] as const;
}

function colorIn({ value, scheme }: {
  value: string;
  scheme: Scheme;
}) {
  const { pairs, value: replaced } = replaceLightDark({
    value,
    nameFor: () => PLACEHOLDER
  });
  const [pair] = pairs;
  return pair === undefined ? value : replaced.replace(`var(${PLACEHOLDER})`, pair[scheme]);
}

function schemeRule({ declaration, scheme }: {
  declaration: Declaration;
  scheme: Scheme;
}) {
  const place = {
    at: declaration.at,
    start: 0,
    end: 0
  };
  const color = colorIn({
    value: declaration.value.trim(),
    scheme
  });
  return {
    ...place,
    kind: BlockKind.AT_RULE,
    name: "media",
    prelude: `(prefers-color-scheme: ${scheme})`,
    children: [{
      ...place,
      kind: BlockKind.RULE,
      selector: NESTING_SELECTOR,
      declarations: resourcesOf(color).map(([property, value]) => longhand({
        declaration,
        property,
        value
      })),
      nested: [],
      nestedAtRules: []
    }]
  } satisfies AtRuleBlock;
}

// A state (`:hover`) keeps the property, for the reasons to refuse: a template reads its resources once.
function hasState(rule: RuleBlock) {
  return rule.selector.replaceAll(FUNCTIONAL_PSEUDO_CLASS, "").includes(STATE_MARK);
}

// The rule's accent with `currentcolor` as the color the rule sets; null for one there is nothing to say of in resources.
function accentOf(rule: RuleBlock) {
  const accent = hasState(rule) ? undefined : rule.declarations.findLast(({ property }) => property === ACCENT_COLOR);
  const color = rule.declarations.findLast(({ property }) => property === COLOR);
  const isOwnColor = accent?.value.trim().toLowerCase() === CURRENT_COLOR;
  const value = isOwnColor ? color?.value : accent?.value;
  const isUnsaid = accent === undefined || value === undefined || value.trim().toLowerCase() === AUTO;
  return isUnsaid ? null : longhand({
    declaration: accent,
    property: ACCENT_COLOR,
    value
  });
}

/** A rule with its `accent-color` written as the accent resources WinUI's templates read, for each theme. */
export function withAccentResources(rule: RuleBlock) {
  const accent = accentOf(rule);
  const isPlain = accent === null;
  if (isPlain) {
    return rule;
  }

  const inSchemes = Object.values(Scheme).map(scheme => schemeRule({
    declaration: accent,
    scheme
  }));
  return {
    ...rule,
    declarations: rule.declarations.filter(({ property }) => property !== ACCENT_COLOR),
    nestedAtRules: [...inSchemes, ...rule.nestedAtRules]
  } satisfies RuleBlock;
}
