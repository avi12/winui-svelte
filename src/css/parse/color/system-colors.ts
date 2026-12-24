// CSS's system colors as WinUI's own resources: the brush a control paints
// that part with, which follows the theme, and the Color for a place that
// takes no brush. A contrast theme has colors of its own by CSS's very names,
// which WinUI's brushes already read there.

/** One system color: a WinUI brush by its custom property, and the Colors that stand for it. */
interface SystemColor {
  readonly brush: string;
  /** The Color in the light and dark themes. */
  readonly themed: string;
  /** The Color in a contrast theme. */
  readonly forced: string;
}

const PAGE = "--solid-background-fill-color-base";
const TEXT = "--text-fill-color-primary";
const TEXT_KEY = "TextFillColorPrimary";
const LINK = "--accent-text-fill-color-primary";
const ACCENT = "--accent-fill-color-default";
const ACCENT_KEY = "SystemAccentColor";
const CONTROL = "--control-fill-color-default";
const CONTROL_KEY = "ControlFillColorDefault";
const WINDOW_TEXT = "SystemColorWindowTextColor";
const BUTTON_TEXT = "SystemColorButtonTextColor";
const BUTTON_FACE = "SystemColorButtonFaceColor";
const HOTLIGHT = "SystemColorHotlightColor";
const HIGHLIGHT = "SystemColorHighlightColor";
const HIGHLIGHT_TEXT = "SystemColorHighlightTextColor";

function systemColor([brush, themed, forced]: readonly [string, string, string]) {
  return {
    brush,
    themed,
    forced
  } satisfies SystemColor;
}

/** The system colors, by their CSS keyword in lower case. */
export function systemColors() {
  const onAccent = systemColor(["--text-on-accent-fill-color-primary", "TextOnAccentFillColorPrimary", HIGHLIGHT_TEXT]);
  const link = systemColor([LINK, ACCENT_KEY, HOTLIGHT]);
  const accent = systemColor([ACCENT, ACCENT_KEY, HIGHLIGHT]);
  const highlight = systemColor(["--accent-fill-color-selected-text-background", ACCENT_KEY, HIGHLIGHT]);
  return new Map<string, SystemColor>([
    ["canvas", systemColor([PAGE, "SolidBackgroundFillColorBase", "SystemColorWindowColor"])],
    ["canvastext", systemColor([TEXT, TEXT_KEY, WINDOW_TEXT])],
    ["linktext", link],
    ["visitedtext", link],
    ["activetext", systemColor(["--accent-text-fill-color-tertiary", ACCENT_KEY, HOTLIGHT])],
    ["buttonface", systemColor([CONTROL, CONTROL_KEY, BUTTON_FACE])],
    ["buttontext", systemColor([TEXT, TEXT_KEY, BUTTON_TEXT])],
    ["buttonborder", systemColor(["--control-stroke-color-default", "ControlStrokeColorDefault", BUTTON_TEXT])],
    ["field", systemColor([CONTROL, CONTROL_KEY, "SystemColorWindowColor"])],
    ["fieldtext", systemColor([TEXT, TEXT_KEY, WINDOW_TEXT])],
    ["highlight", highlight],
    ["highlighttext", systemColor(["--text-on-accent-fill-color-selected-text", "TextOnAccentFillColorSelectedText", HIGHLIGHT_TEXT])],
    ["selecteditem", accent],
    ["selecteditemtext", onAccent],
    ["mark", systemColor(["--system-fill-color-caution-background", "SystemFillColorCautionBackground", HIGHLIGHT])],
    ["marktext", systemColor([TEXT, TEXT_KEY, HIGHLIGHT_TEXT])],
    ["graytext", systemColor(["--text-fill-color-disabled", "TextFillColorDisabled", "SystemColorGrayTextColor"])],
    ["accentcolor", accent],
    ["accentcolortext", onAccent]
  ]);
}

/** The Color resource a system color keyword is; undefined for any other word. */
export function systemColorKey({ keyword, isForced }: {
  keyword: string;
  isForced: boolean;
}) {
  const color = systemColors().get(keyword.toLowerCase());
  return isForced ? color?.forced : color?.themed;
}

/** The Color that stands for one of WinUI's brushes a system color is painted with, for a place that takes no brush. */
export function colorOfSystemBrush(customProperty: string) {
  return [...systemColors().values()].find(({ brush }) => brush === customProperty)?.themed;
}

const TAKES_COLOR = /color$|^(?:-\w+-)?(?:background|border|outline|fill|stroke|box-shadow|text-shadow|text-decoration|text-emphasis|column-rule|mask|caret)(?:-|$)/u;
// A quoted string or a url(), whose words are no colors, or a word on its own.
const WORDS = /"[^"]*"|'[^']*'|url\([^)]*\)|(?<![\w#.-])[a-z]+(?![\w(-])/giu;

/** A declaration's value with its system colors as the WinUI brushes that have that meaning. */
export function replaceSystemColors({ property, value }: {
  property: string;
  value: string;
}) {
  const isColorless = property.startsWith("--") || !TAKES_COLOR.test(property);
  if (isColorless) {
    return value;
  }

  const colors = systemColors();
  return value.replaceAll(WORDS, word => {
    const color = colors.get(word.toLowerCase());
    return color === undefined ? word : `var(${color.brush})`;
  });
}
