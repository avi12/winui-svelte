import { resourceNamed, winuiStyleOf } from "winui-svelte-ide/resources/resource-table.ts";

// What a WinUI style key (`AccentButtonStyle`) is: a sentence that says which control it styles and how it looks, and
// the picture of it, both drawn from the style's own setters in generic.xaml (the data set's `styles`)

const NAMESPACE = "http://www.w3.org/2000/svg";
const VIEW = 24;
const HALF = 12;
const INSET = 2;
const NEUTRAL_FILL = "#88888822";
const NEUTRAL_LINE = "#88888899";
const NEUTRAL_INK = "#888888";
const ALPHA_HEX = /^#([\da-f]{6})([\da-f]{2})$/iu;
const HEX_RADIX = 16;
const BYTE = 255;
const STYLE_SUFFIX = /Style$/u;
const CAMEL_BOUNDARY = /(?<=[a-z\d])(?=[A-Z])/gu;
const FONT_WEIGHTS = new Map([
  ["Light", 300],
  ["SemiLight", 350],
  ["Normal", 400],
  ["SemiBold", 600],
  ["Bold", 700]
]);
const MAX_RADIUS = 10;
const MIN_FONT = 9;
const MAX_FONT = 20;
const FONT_SCALE = 0.55;

const StyleRole = {
  TEXT: "text",
  BUTTON: "button",
  TOGGLE: "toggle",
  SLIDER: "slider",
  CHECK: "check",
  RADIO: "radio",
  FIELD: "field",
  BOX: "box"
} as const;
type StyleRole = typeof StyleRole[keyof typeof StyleRole];

/** How a name is spoken as words; the plugin that can import `intellij-svelte/language` passes its `nameToWords`. */
export type NameWords = (name: string) => string;

/** The words of a name where the caller has no `nameToWords`, as the VS Code extension has. */
export function splitWords(name: string) {
  return name.split(CAMEL_BOUNDARY).join(" ").toLowerCase();
}

function roleOf(target: string) {
  const isText = target === "TextBlock" || target === "RichTextBlock";
  const isField = /(?:TextBox|PasswordBox|RichEditBox|NumberBox|ComboBox|DatePicker|TimePicker|AutoSuggestBox)$/u.test(target);
  if (isText) {
    return StyleRole.TEXT;
  }

  const isButton = target.endsWith("Button") || target === "ButtonBase";
  if (isButton) {
    return StyleRole.BUTTON;
  }

  if (target === "ToggleSwitch") {
    return StyleRole.TOGGLE;
  }

  if (target === "Slider") {
    return StyleRole.SLIDER;
  }

  if (target === "CheckBox") {
    return StyleRole.CHECK;
  }

  if (target === "RadioButton") {
    return StyleRole.RADIO;
  }

  return isField ? StyleRole.FIELD : StyleRole.BOX;
}

// A transparent brush draws as the neutral one, so the shape of the control still shows
const CLEAR = /^#[\da-f]{6}0[0-3]$/iu;
const MAX_CHECK_RADIUS = 3;

function paintOf({ attribute, css, fallback }: {
  attribute: "fill" | "stroke";
  css: string | undefined;
  fallback: string;
}) {
  const color = css === undefined || CLEAR.test(css) ? fallback : css;
  const match = ALPHA_HEX.exec(color);
  const opacity = match === null ? undefined : (Number.parseInt(match[2] ?? "ff", HEX_RADIX) / BYTE).toFixed(2);
  return match === null ? `${attribute}="${color}"` : `${attribute}="#${match[1] ?? ""}" ${attribute}-opacity="${opacity}"`;
}

type Theme = "light" | "dark";

function themeColor({ resource, theme }: {
  resource: string | undefined;
  theme: Theme;
}) {
  return resource === undefined ? undefined : resourceNamed(resource)?.[theme];
}

// The shape of a style's control in one theme, clipped to its half of the picture
function halfDrawing({ name, theme, foreground }: {
  name: string;
  theme: Theme;
  foreground: string;
}) {
  const style = winuiStyleOf(name);
  if (style === undefined) {
    return "";
  }

  const fill = themeColor({
    resource: style.background,
    theme
  });
  const line = themeColor({
    resource: style.border,
    theme
  });
  const ink = themeColor({
    resource: style.foreground,
    theme
  });
  const radius = Math.min(style.cornerRadius ?? 0, MAX_RADIUS);
  const box = `<rect x="${INSET}" y="${INSET + 3}" width="${VIEW - 2 * INSET}" height="${VIEW - 2 * INSET - 6}" rx="${radius}" ${paintOf({
     attribute: "fill",
     css: fill,
     fallback: NEUTRAL_FILL 
  })} ${paintOf({
     attribute: "stroke",
     css: line,
     fallback: NEUTRAL_LINE 
  })} stroke-width="1.2"/>`;
  const label = `<path d="M7 12 H17" ${paintOf({
     attribute: "stroke",
     css: ink,
     fallback: foreground 
  })} stroke-width="2" stroke-linecap="round"/>`;
  switch (roleOf(style.target)) {
    case StyleRole.TEXT: {
      const weight = FONT_WEIGHTS.get(style.fontWeight ?? "Normal") ?? FONT_WEIGHTS.get("Normal");
      const size = Math.min(MAX_FONT, Math.max(MIN_FONT, (style.fontSize ?? 14) * FONT_SCALE));
      return `<text x="${HALF}" y="${HALF}" font-family="Segoe UI Variable, Segoe UI, sans-serif" font-size="${size}" font-weight="${weight}" text-anchor="middle" dominant-baseline="central" fill="${ink ?? foreground}">Aa</text>`;
    }

    case StyleRole.BUTTON:
      return box + label;
    case StyleRole.TOGGLE:
      return `<rect x="${INSET}" y="7" width="20" height="10" rx="5" ${paintOf({
         attribute: "fill",
         css: fill,
         fallback: NEUTRAL_FILL 
      })} ${paintOf({
         attribute: "stroke",
         css: line,
         fallback: NEUTRAL_LINE 
      })} stroke-width="1.2"/><circle cx="16" cy="12" r="3" ${paintOf({
         attribute: "fill",
         css: ink,
         fallback: NEUTRAL_INK 
      })}/>`;
    case StyleRole.SLIDER:
      return `<path d="M3 12 H21" ${paintOf({
         attribute: "stroke",
         css: fill,
         fallback: NEUTRAL_LINE 
      })} stroke-width="3" stroke-linecap="round"/><path d="M3 12 H13" ${paintOf({
         attribute: "stroke",
         css: ink,
         fallback: NEUTRAL_INK 
      })} stroke-width="3" stroke-linecap="round"/><circle cx="13" cy="12" r="3.5" fill="none" ${paintOf({
         attribute: "stroke",
         css: line,
         fallback: NEUTRAL_LINE 
      })} stroke-width="1.5"/>`;
    case StyleRole.CHECK:
      return `<rect x="5" y="5" width="14" height="14" rx="${Math.min(radius, MAX_CHECK_RADIUS)}" ${paintOf({
         attribute: "fill",
         css: fill,
         fallback: NEUTRAL_FILL 
      })} ${paintOf({
         attribute: "stroke",
         css: line,
         fallback: NEUTRAL_LINE 
      })} stroke-width="1.4"/><path d="M8.5 12.5 L11 15 L16 9" fill="none" ${paintOf({
         attribute: "stroke",
         css: ink,
         fallback: foreground 
      })} stroke-width="1.8" stroke-linecap="round"/>`;
    case StyleRole.RADIO:
      return `<circle cx="12" cy="12" r="7" ${paintOf({
         attribute: "fill",
         css: fill,
         fallback: NEUTRAL_FILL 
      })} ${paintOf({
         attribute: "stroke",
         css: line,
         fallback: NEUTRAL_LINE 
      })} stroke-width="1.4"/><circle cx="12" cy="12" r="3" ${paintOf({
         attribute: "fill",
         css: ink,
         fallback: foreground 
      })}/>`;
    case StyleRole.FIELD:
      return `${box}<path d="M7 9 V15" ${paintOf({
         attribute: "stroke",
         css: ink,
         fallback: foreground 
      })} stroke-width="1.6" stroke-linecap="round"/>`;
    default:
      return box;
  }
}

function halfOf({ name, theme, x, foreground }: {
  name: string;
  theme: Theme;
  x: number;
  foreground: string;
}) {
  return `<clipPath id="${theme}"><rect x="${x}" y="0" width="${HALF}" height="${VIEW}"/></clipPath><g clip-path="url(#${theme})">${halfDrawing({
    name,
    theme,
    foreground
  })}</g>`;
}

/**
 * The picture of a WinUI style key, drawn from its setters: the control's shape or the text sample, the light theme on
 * the left half and the dark theme on the right, so it reads in either theme; undefined for a key WinUI does not have.
 */
export function styleKeySvg({ name, foreground = NEUTRAL_INK, size }: {
  name: string;
  foreground?: string | undefined;
  size: number;
}) {
  if (winuiStyleOf(name) === undefined) {
    return undefined;
  }

  return `<svg xmlns="${NAMESPACE}" width="${size}" height="${size}" viewBox="0 0 ${VIEW} ${VIEW}">${halfOf({
     name,
     theme: "light",
     x: 0,
     foreground 
  })}${halfOf({
     name,
     theme: "dark",
     x: HALF,
     foreground 
  })}<path d="M${HALF} 1 V${VIEW - 1}" stroke="${NEUTRAL_LINE}" stroke-width="0.6" stroke-dasharray="1 1.5"/></svg>`;
}

// What the setters say, in words
function facts({ name, words }: { name: string; words: NameWords }) {
  const style = winuiStyleOf(name);
  if (style === undefined) {
    return [];
  }

  return [
    ...style.background === undefined ? [] : [`fill ${words(style.background)}`],
    ...style.foreground === undefined ? [] : [`text ${words(style.foreground)}`],
    ...style.border === undefined ? [] : [`border ${words(style.border)}`],
    ...style.cornerRadius === undefined || style.cornerRadius === 0 ? [] : [`${style.cornerRadius} px corners`],
    ...style.fontSize === undefined ? [] : [`${style.fontSize} px text`],
    ...style.fontWeight === undefined ? [] : [`${words(style.fontWeight)} weight`]
  ];
}

/**
 * What a WinUI style key is: the control it styles, the look its setters give and the style it builds on, in one
 * sentence of its own; undefined for a key WinUI does not have.
 */
export function styleKeyDescription({ name, words = splitWords }: { name: string; words?: NameWords }) {
  const style = winuiStyleOf(name);
  if (style === undefined) {
    return undefined;
  }

  const role = words(name.replace(STYLE_SUFFIX, "")).replace(words(style.target), "").replace(/\s+/gu, " ").trim();
  const lead = role === "" ? `The style of a ${style.target}` : `The ${role} style of a ${style.target}`;
  const look = facts({
    name,
    words
  });
  const base = style.basedOn === undefined ? "" : `, built on ${style.basedOn}`;
  return `${lead}${look.length === 0 ? "" : `: ${look.join(", ")}`}${base}; the rule's declarations are set on top of its setters.`;
}
