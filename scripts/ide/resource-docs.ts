import { readFileSync } from "node:fs";
import path from "node:path";
import { z } from "zod";

// The Microsoft Learn pages a WinUI resource's popup links to: the control it styles (from web-types.json, whose
// elements carry their Learn page), the accent color page when it follows the accent, the API page of its value type
// and the theme resources page every resource belongs to

const PACKAGE_ROOT = path.join(import.meta.dirname, "..", "..");
const WEB_TYPES_FILE = path.join(PACKAGE_ROOT, "web-types.json");
const LEARN = "https://learn.microsoft.com/windows";
const API = `${LEARN}/windows-app-sdk/api/winrt`;
const THEME_RESOURCES = {
  label: "XAML theme resources",
  url: `${LEARN}/apps/develop/platform/xaml/xaml-theme-resources`
};
const ACCENT = {
  label: "Accent color",
  url: `${LEARN}/apps/design/signature-experiences/color#accent-color`
};
// Base classes whose names would match half the resources (`ControlStrokeColorDefault`), never the control a resource styles
const TOO_GENERAL = new Set(["Control", "Panel", "UIElement", "FrameworkElement", "Shape", "ContentControl", "ItemsControl"]);
const ACCENT_COLOR = /^SystemAccentColor/u;
const CONTROLS_NAMESPACE = ".controls.";

const valueTypes = new Map([
  ["Color", "Windows.UI.Color"],
  ["Thickness", "Microsoft.UI.Xaml.Thickness"],
  ["CornerRadius", "Microsoft.UI.Xaml.CornerRadius"],
  ["FontWeight", "Windows.UI.Text.FontWeight"],
  ["FontFamily", "Microsoft.UI.Xaml.Media.FontFamily"],
  ["GridLength", "Microsoft.UI.Xaml.GridLength"]
]);

const webTypesSchema = z.object({
  contributions: z.object({
    html: z.object({
      elements: z.array(
                  z.object({
        name: z.string(),
        "doc-url": z.string().optional()
      })
                )
    })
  })
});

/** A link of a popup: what it says and where it leads. */
interface DocLink {
  label: string;
  url: string;
}

function controlPages() {
  const { elements } = webTypesSchema.parse(JSON.parse(readFileSync(WEB_TYPES_FILE, "utf8"))).contributions.html;
  return elements
    .flatMap(element => {
      const url = element["doc-url"];
      const isControl = url?.includes(CONTROLS_NAMESPACE) === true && !TOO_GENERAL.has(element.name);
      return isControl
        ? [
          {
            name: element.name,
            url
          }
        ]
        : [];
    })
    .toSorted((first, second) => second.name.length - first.name.length);
}

// The longest control name that stands as whole words in the resource's name (`AccentButtonBackground` → Button)
function controlOf({ name, controls }: { name: string; controls: readonly {
   name: string;
   url: string 
}[] }) {
  return controls.find(control => new RegExp(`${control.name}(?![a-z])`, "u").test(name));
}

function apiPage(type: string) {
  const base = type.startsWith("Windows.") ? "https://learn.microsoft.com/uwp/api" : API;
  return {
    label: type.split(".").at(-1) ?? type,
    url: `${base}/${type.toLowerCase()}`
  };
}

function brushType({ isAcrylic, hasStops }: { isAcrylic: boolean; hasStops: boolean }) {
  if (isAcrylic) {
    return "Microsoft.UI.Xaml.Media.AcrylicBrush";
  }

  return hasStops ? "Microsoft.UI.Xaml.Media.LinearGradientBrush" : "Microsoft.UI.Xaml.Media.SolidColorBrush";
}

/** Makes the function that gives each resource its Learn links, reading the control pages once. */
export function resourceDocs() {
  const controls = controlPages();
  return ({ name, kind, chain, isAcrylic, hasStops }: {
    name: string;
    kind: string;
    chain: readonly string[];
    isAcrylic: boolean;
    hasStops: boolean;
  }) => {
    const control = controlOf({
      name,
      controls
    });
    const isBrush = kind === "Brush" || (kind === "Alias" && chain.length > 1);
    const type = isBrush
      ? brushType({
        isAcrylic,
        hasStops
      })
      : valueTypes.get(kind);
    const links: DocLink[] = [
      ...control === undefined
        ? []
        : [
          {
            label: control.name,
            url: control.url
          }
        ],
      ...chain.some(step => ACCENT_COLOR.test(step)) ? [ACCENT] : [],
      ...type === undefined ? [] : [apiPage(type)],
      THEME_RESOURCES
    ];
    return links;
  };
}

// What a resource name ends with, longest first, and the thing it is
const PROPERTIES: readonly (readonly [suffix: string, phrase: string])[] = [
  ["CornerRadius", "corner radius"],
  ["FontSize", "font size"],
  ["FontWeight", "font weight"],
  ["FontFamily", "font family"],
  ["BorderThemeThickness", "border thickness"],
  ["ThemeThickness", "thickness"],
  ["ThemePadding", "padding"],
  ["BorderBrush", "border brush"],
  ["Foreground", "text brush"],
  ["Background", "background brush"],
  ["FillColor", "fill color"],
  ["StrokeColor", "stroke color"],
  ["Padding", "padding"],
  ["Margin", "margin"],
  ["Thickness", "thickness"],
  ["Spacing", "spacing"],
  ["Height", "height"],
  ["Width", "width"],
  ["Opacity", "opacity"],
  ["Duration", "duration"],
  ["Radius", "radius"],
  ["Stroke", "stroke"],
  ["Fill", "fill"],
  ["Brush", "brush"],
  ["Color", "color"],
  ["Size", "size"],
  ["Offset", "offset"]
];
const STATES: readonly (readonly [suffix: string, phrase: string])[] = [
  ["PointerOver", "while the pointer is over it"],
  ["Pressed", "while it is pressed"],
  ["Disabled", "while it is disabled"],
  ["Focused", "while it has focus"],
  ["Selected", "when it is selected"],
  ["Checked", "when it is checked"],
  ["Default", "in its normal state"],
  ["Secondary", "as the secondary shade"],
  ["Tertiary", "as the tertiary shade"]
];
const KIND_NOUNS = new Map([
  ["Brush", "brush"],
  ["Color", "color"],
  ["CornerRadius", "corner radius"],
  ["Thickness", "thickness"],
  ["Double", "number"],
  ["FontFamily", "font family"],
  ["FontWeight", "font weight"],
  ["GridLength", "length"],
  ["String", "text"],
  ["Boolean", "flag"],
  ["Alias", "resource"]
]);
const CAMEL = /(?<=[a-z\d])(?=[A-Z])/gu;

function wordsOf(text: string) {
  return text.split(CAMEL).join(" ").toLowerCase();
}

function stripped({ text, table }: {
  text: string;
  table: readonly (readonly [suffix: string, phrase: string])[];
}) {
  const found = table.find(([suffix]) => text.endsWith(suffix) && text.length > suffix.length);
  return found === undefined ? {
     rest: text,
     phrase: undefined 
  } : {
     rest: text.slice(0, -found[0].length),
     phrase: found[1] 
  };
}

/** One sentence of what a theme resource is for, read from its name: the property, whose it is and the state it is for. */
export function describeResource({ name, kind }: { name: string; kind: string }) {
  const state = stripped({
    text: name,
    table: STATES
  });
  const property = stripped({
    text: state.rest,
    table: PROPERTIES
  });
  const what = property.phrase ?? KIND_NOUNS.get(kind) ?? "resource";
  const subject = wordsOf(property.rest);
  const owner = subject === "" ? "" : ` used by ${subject}`;
  const when = state.phrase === undefined ? "" : `, ${state.phrase}`;
  return `The ${what}${owner}${when}.`;
}
