import { isWrappingCanvas } from "#src/css/translate/wrap/wrap-detect.js";
import { alignmentProperty } from "#src/css/translate/layout/layout-properties.js";
import { enumMap, keywordProperty, lengthProperty, multiple, setter } from "#src/css/translate/engine/property-kit.js";
import type { PropertyGroup } from "#src/css/translate/engine/property-kit.js";
import { parseNumber } from "#src/css/parse/math/values.js";
import { textBox } from "./text-box-properties.ts";

/** `font-stretch`, as the Windows.UI.Text.FontStretch of a control or text element. */
const FONT_STRETCHES = "ultra-condensed extra-condensed condensed semi-condensed normal semi-expanded expanded"
  + " extra-expanded ultra-expanded";
const fontStretches = enumMap(
  FONT_STRETCHES.split(" ").map(word => [
    word,
    word.replaceAll(/(?:^|-)([a-z])/gu, (_, letter: string) => letter.toUpperCase())
  ])
);

/** `direction`, as FlowDirection. */
const directions = enumMap([
  ["ltr", "LeftToRight"],
  ["rtl", "RightToLeft"]
]);

/** `font-variant-emoji`, as IsColorFontEnabled: a color font without its colors is the outline of the text form. */
const emojiForms = enumMap([
  ["normal", "True"],
  ["emoji", "True"],
  ["text", "False"]
]);

/** `unicode-bidi`, as TextReadingOrder: the direction the element is given, or the one its first strong letter has. */
const readingOrders = enumMap([
  ["normal", "UseFlowDirection"],
  ["plaintext", "DetectFromContent"]
]);

/** `text-size-adjust`, as IsTextScaleFactorEnabled: whether the user's text size setting of Windows enlarges the text. */
const textScaling = enumMap([
  ["auto", "True"],
  ["none", "False"],
  ["100%", "False"]
]);

/** `forced-color-adjust`, as HighContrastAdjustment. */
const contrastAdjustments = enumMap([
  ["auto", "Auto"],
  ["none", "None"]
]);

/** The keyword properties of the control group: the WinUI property each sets and the value of each keyword. */
export const CONTROL_KEYWORDS = new Map([
  ["font-stretch", {
    property: "FontStretch",
    choices: fontStretches
  }],
  ["direction", {
    property: "FlowDirection",
    choices: directions
  }],
  ["font-variant-emoji", {
    property: "IsColorFontEnabled",
    choices: emojiForms
  }],
  ["unicode-bidi", {
    property: "TextReadingOrder",
    choices: readingOrders
  }],
  ["text-size-adjust", {
    property: "IsTextScaleFactorEnabled",
    choices: textScaling
  }],
  ["forced-color-adjust", {
    property: "HighContrastAdjustment",
    choices: contrastAdjustments
  }]
]);

/** `background-clip`: the edge a Background paints to. */
const backgroundClips = enumMap([
  ["border-box", "OuterBorderEdge"],
  ["padding-box", "InnerBorderEdge"]
]);

const backgroundClip = {
  members: ["background-clip"],
  property: "BackgroundSizing",
  lower(input) {
    // The background group reads a list, content-box and text, and refuses what is none
    const value = backgroundClips.get(input.reading("background-clip").declaration.value.trim().toLowerCase());
    return value === undefined ? [] : [setter({
      property: "BackgroundSizing",
      value
    })];
  }
} satisfies PropertyGroup;

// A negative index takes the control out of the tab order, as tabindex="-1" does.
const tabIndex = multiple({
  member: "tab-index",
  parse(reader) {
    const word = reader.single();
    const isWordMissing = word === null;
    if (isWordMissing) {
      return [];
    }

    const index = parseNumber(word);
    const isIndexInvalid = index === null || !Number.isInteger(index);
    if (isIndexInvalid) {
      reader.expectedToken({
        what: "an integer",
        token: word
      });
      return [];
    }

    const isNegative = index < 0;
    if (isNegative) {
      return [setter({
        property: "IsTabStop",
        value: "False"
      })];
    }

    return [setter({
      property: "TabIndex",
      value: String(index)
    })];
  }
});

const TEXT_INDENT = "text-indent";

/** The members the control groups lower, which a sheet using one opts in for. */
export const CONTROL_MEMBERS = [
  ...CONTROL_KEYWORDS.keys(),
  ...textBox.members,
  TEXT_INDENT,
  "background-clip",
  "tab-index",
  "align-items",
  "justify-content"
];

// A wrapping canvas reads these two itself.
function unlessWrapping(group: PropertyGroup) {
  return {
    ...group,
    lower: input => isWrappingCanvas(input) ? [] : group.lower(input)
  } satisfies PropertyGroup;
}

/** The groups of the control properties that CONTROL_MEMBERS lists. */
export function controlGroups() {
  return [
    ...[...CONTROL_KEYWORDS].map(([member, spec]) => keywordProperty({
      member,
      ...spec
    })),
    textBox,
    lengthProperty({
      member: TEXT_INDENT,
      property: "TextIndent"
    }),
    backgroundClip,
    tabIndex,
    unlessWrapping(
      alignmentProperty({
        member: "align-items",
        property: "VerticalContentAlignment",
        startName: "Top",
        endName: "Bottom"
      })
    ),
    unlessWrapping(
      alignmentProperty({
        member: "justify-content",
        property: "HorizontalContentAlignment",
        startName: "Left",
        endName: "Right"
      })
    )
  ];
}
