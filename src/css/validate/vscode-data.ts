import type { CssDataProperty } from "intellij-svelte/doc-links";
import { FONT_FAMILY_NAMES } from "#src/components/values/font-family-name.js";
import { LENGTH_UNITS, LengthUnitKind } from "#src/css/parse/math/units.js";
import {
  DISCRETE_MEMBERS,
  discretePropertyOf,
  discreteValueOf,
  discreteWordsOf
} from "#src/css/translate/animation/discrete-properties.js";
import { NEWER_AT_RULES, NEWER_PROPERTIES } from "./newer-css.ts";
import { GRID_TRACK_PROPERTIES } from "#src/css/translate/layout/grid-track-verdicts.js";
import { CONTROL_KEYWORDS } from "#src/css/translate/text/text-control-properties.js";
import { TYPOGRAPHY_KEYWORDS, typographyFeatures } from "#src/css/translate/text/typography-properties.js";
import type { TypographyKeywords } from "#src/css/translate/text/typography-properties.js";
import styleKeys from "#src/css/winui-resources.g.json" with { type: "json" };
import { WINUI_ONLY_PROPERTIES } from "#src/css/translate/shorthand/winui-only-properties.js";

// What each shipped font is for, in a few words; the rest are plain sans-serif text faces
const DEFAULT_FONT_KIND = "a sans-serif text face";
const FONT_KINDS = new Map([
  ["Consolas", "a monospaced face for code"],
  ["Cascadia Code", "a monospaced face for code, with programming ligatures"],
  ["Cascadia Mono", "a monospaced face for code, without ligatures"],
  ["Courier New", "a monospaced typewriter face"],
  ["Lucida Console", "a monospaced console face"],
  ["Segoe Fluent Icons", "the icon font of Windows 11, drawn by code point"],
  ["Segoe MDL2 Assets", "the icon font of Windows 10, drawn by code point"],
  ["Segoe UI Emoji", "the color emoji face"],
  ["Segoe UI Symbol", "a face of symbols and pictographs"],
  ["Segoe UI Variable", "the variable system face of Windows 11"],
  ["Segoe UI", "the system face of Windows"],
  ["Segoe Script", "a cursive handwriting face"],
  ["Segoe Print", "a printed handwriting face"],
  ["Gabriola", "a decorative script face"],
  ["Comic Sans MS", "an informal casual face"],
  ["Impact", "a heavy condensed headline face"],
  ["Times New Roman", "a serif text face"],
  ["Cambria", "a serif text face for screens"],
  ["Georgia", "a serif text face for screens"],
  ["Palatino Linotype", "a serif book face"],
  ["Sitka", "a serif face with text and display sizes"],
  ["Malgun Gothic", "the Korean system face"],
  ["Microsoft YaHei UI", "the Simplified Chinese system face"],
  ["Yu Gothic UI", "the Japanese system face"],
  ["Nirmala UI", "the face for Indic scripts"],
  ["Ebrima", "the face for African scripts"]
]);

const CUSTOM_DATA_VERSION = 1.1;

function unitsOf(kind: LengthUnitKind) {
  return [...LENGTH_UNITS].filter(([, unit]) => unit.kind === kind).map(([name]) => name);
}

const TRACK_DESCRIPTION = "WinUI: a track is auto, a length or an fr size, and they mix freely; repeat(N, ...) and named lines are written out when building, and repeat(auto-fill|auto-fit, ...) follows the width. No WinUI equivalent: subgrid, masonry and % tracks (the editor's diagnostics say what to write instead).";

const TIMELINE_DESCRIPTION = "WinUI: links an animation to a scroll viewer through Composition. Values: auto, none, scroll([nearest | root | self] [block | inline | x | y]), view([axis] [inset]) or a name a scroll-timeline-name or view-timeline-name gave. It drives opacity, translate, scale and rotate only, straight (animation-timing-function: linear).";

const RANGE_DESCRIPTION = "WinUI: the part of a scroll or view timeline the animation spans. normal, a length in px or a percentage; a view timeline also takes cover, contain, entry, exit, entry-crossing and exit-crossing with an offset.";

const LAYOUT_ALIGNMENT_DESCRIPTION = "WinUI: on a stack panel or grid the build lowers it into the children (each child's align-self or justify-self, or spacer tracks), so it applies to a container written in the component, outside an @media.";

const FEATURE_SETTINGS_DESCRIPTION = `WinUI: sets the Typography attached properties for these OpenType features, written as "tag" on, off or a whole number: ${[...typographyFeatures().keys()].join(", ")}. Any other tag is an error.`;

const OPTICAL_SIZING_DESCRIPTION = "WinUI: only auto, since DirectWrite applies a variable font's optical size axis from the font size and nothing turns it off.";

const VARIANT_DESCRIPTION = "WinUI: sets the Typography attached properties of the font-variant-* longhands it names (caps, numeric, ligatures, position, alternates, east-asian) and puts the others back to normal.";

function typographyProperty([member, spec]: readonly [string, TypographyKeywords]) {
  return {
    name: member,
    description: "WinUI: sets Typography attached properties; only these keywords are accepted.",
    values: [...spec.normalWords, ...spec.keywords.keys()].map(word => ({
      name: word,
      description: spec.keywords.get(word)?.map(([property, value]) => `Typography.${property}: ${value}`).join(", ") ?? "the defaults"
    }))
  };
}

function discreteProperty(member: string) {
  return {
    name: member,
    description: `WinUI: sets ${discretePropertyOf(member)}; only these keywords are accepted.`,
    values: discreteWordsOf(member).map(word => ({
      name: word,
      description: `${discretePropertyOf(member)}: ${discreteValueOf({
        member,
        word
      })}`
    }))
  };
}

const BASED_ON_PROPERTY = "-winui-based-on";

// The keys `-winui-based-on` takes are the Styles the resources define, so the data lists them rather than a copy
function valuesOf(property: (typeof WINUI_ONLY_PROPERTIES)[number]) {
  if (property.name === BASED_ON_PROPERTY) {
    return {
      values: styleKeys.Style.map(name => ({
        name,
        description: `The WinUI Style ${name}: the rule's declarations are set on top of its setters.`
      }))
    };
  }

  return property.values === undefined ? {} : { values: property.values };
}

/**
 * The VS Code custom data (`css.customData`) for WinUI's CSS dialect, built
 * from the same tables the translation and the validator read: the `-winui-*`
 * properties an editor's own CSS checker does not know, and what WinUI allows
 * for the properties it limits (grid tracks, units, the keywords of a property
 * that takes a fixed set). Written to
 * `vscode-css-data.json` by `scripts/css/export-vscode-css-data.ts`.
 */
export function vscodeCssData() {
  const units = [
    `Native, as written: ${unitsOf(LengthUnitKind.NATIVE).join(", ")}.`,
    `No WinUI equivalent (an error that says what to write): ${unitsOf(LengthUnitKind.UNSUPPORTED).join(", ")}.`
  ].join(" ");
  const properties: readonly CssDataProperty[] = [
      ...WINUI_ONLY_PROPERTIES.map(property => ({
        name: property.name,
        syntax: property.syntax,
        description: property.syntax === "<length>" ? `${property.description} Units: ${units}` : property.description,
        ...valuesOf(property)
      })),
      {
        name: "font-family",
        description: "WinUI: a font family installed on Windows; the names offered here ship with it, any other installed family works as well.",
        values: FONT_FAMILY_NAMES.map(name => ({
          name: `"${name}"`,
          description: `${name}: ${FONT_KINDS.get(name) ?? DEFAULT_FONT_KIND}, one of the fonts Windows ships.`
        }))
      },
      ...DISCRETE_MEMBERS.map(discreteProperty),
      ...[...CONTROL_KEYWORDS].map(([member, spec]) => ({
        name: member,
        description: `WinUI: sets ${spec.property}; only these keywords are accepted.`,
        values: [...spec.choices].map(([word, value]) => ({
          name: word,
          description: `${spec.property}: ${value}`
        }))
      })),
      ...[...TYPOGRAPHY_KEYWORDS].map(typographyProperty),
      {
        name: "font-feature-settings",
        description: FEATURE_SETTINGS_DESCRIPTION
      },
      {
        name: "font-optical-sizing",
        description: OPTICAL_SIZING_DESCRIPTION
      },
      {
        name: "font-variant",
        description: VARIANT_DESCRIPTION
      },
      {
        name: "animation-timeline",
        description: TIMELINE_DESCRIPTION
      },
      ...["animation-range", "animation-range-start", "animation-range-end"].map(name => ({
        name,
        description: RANGE_DESCRIPTION
      })),
      ...["align-items", "justify-content"].map(name => ({
        name,
        description: LAYOUT_ALIGNMENT_DESCRIPTION
      })),
      ...[...GRID_TRACK_PROPERTIES].map(name => ({
        name,
        description: TRACK_DESCRIPTION
      })),
      ...NEWER_PROPERTIES
  ];
  return {
    version: CUSTOM_DATA_VERSION,
    properties,
    atDirectives: NEWER_AT_RULES
  };
}
