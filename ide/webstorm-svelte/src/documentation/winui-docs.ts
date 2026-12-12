import { defineSymbolDocs, SymbolKind } from "intellij-svelte/language";
import type { SymbolContext } from "intellij-svelte/language";
import { z } from "zod";

import cssData from "../../../../src/css/validate/vscode-css-data.json" with { type: "json" };
import resources from "../../../../src/css/winui-resources.g.json" with { type: "json" };
import { FluentGlyph } from "../../../../src/components/fluent-glyph.ts";
import { SystemFont } from "../../../../src/components/values/font-family-name.ts";
import { WINUI_ONLY_PROPERTIES } from "../../../../src/css/translate/shorthand/winui-only-properties.ts";
import { cssPropertyLink, learnLink, styleKeyLink } from "winui-svelte-ide/symbol-docs/learn-links.ts";
import { controlDocUrl } from "winui-svelte-ide/symbol-docs/web-types-docs.ts";
import webTypes from "../../../../web-types.json" with { type: "json" };

const BASED_ON = "-winui-based-on";

const STYLE_SOURCE = z
  .object({
    source: z.string(),
    Style: z.array(z.string()),
  })
  .parse(resources);
const styleKeys = new Set(STYLE_SOURCE.Style);

const valueSchema = z.object({
  name: z.string(),
  description: z.string().optional(),
});
const cssDataSchema = z.object({
  properties: z.array(
    z.object({
      name: z.string(),
      syntax: z.string().optional(),
      description: z.string().optional(),
      values: z.array(valueSchema).optional(),
    }),
  ),
});
const attributeSchema = z.object({
  name: z.string(),
  description: z.string().optional(),
  "doc-url": z.string().optional(),
  value: z.object({ type: z.unknown() }).optional(),
  values: z.array(valueSchema).optional(),
});
const webTypesSchema = z.object({
  contributions: z.object({
    html: z.object({
      elements: z.array(
        z.object({
          name: z.string(),
          description: z.string().optional(),
          "doc-url": z.string().optional(),
          attributes: z.array(attributeSchema).optional(),
        }),
      ),
    }),
    js: z
      .object({
        events: z.array(
          z.object({
            name: z.string(),
            description: z.string().optional(),
          }),
        ),
      })
      .optional(),
  }),
});

function valueDocs(
  values:
    | readonly {
        name: string;
        description?: string | undefined;
      }[]
    | undefined,
) {
  return values?.map(({ name, description }) =>
    description === undefined
      ? { name }
      : {
          name,
          description,
        },
  );
}

// The `-winui-*` properties come from the list the build validates against, so their keywords and examples have one
// home; every other property comes from the custom data the editors load, which says what WinUI does with it.
function cssProperties() {
  const ownByName = new Map(WINUI_ONLY_PROPERTIES.map((property) => [property.name, property]));
  return cssDataSchema.parse(cssData).properties.map(property => {
    const own = ownByName.get(property.name);
    const values = valueDocs(own?.values ?? property.values);
    return {
      kind: SymbolKind.CSS_PROPERTY,
      name: property.name,
      description: own?.description ?? property.description ?? `A WinUI-aware ${property.name}.`,
      ...(property.syntax === undefined ? {} : { syntax: property.syntax }),
      ...(values === undefined ? {} : { values }),
      ...(own?.example === undefined ? {} : { example: own.example }),
      ...cssPropertyLink(property.name),
    };
  });
}

function styleKey({ kind, name, parent }: SymbolContext) {
  const isStyleValue = kind === SymbolKind.CSS_VALUE && parent === BASED_ON;
  if (!isStyleValue) {
    return undefined;
  }

  const isKnown = styleKeys.has(name);
  return {
    kind,
    name,
    parent,
    title: isKnown ? `${name} (WinUI style)` : name,
    description: isKnown
      ? `A style of ${STYLE_SOURCE.source}: this rule starts from its setters and sets its own declarations on top.`
      : `Not a style ${STYLE_SOURCE.source} defines; the build rejects it. A key looks like BodyTextBlockStyle.`,
    ...(isKnown ? { expands: `the setters of ${name}, then this rule's declarations` } : {}),
    ...styleKeyLink({
      key: name,
      controlUrl: controlDocUrl
    }),
  };
}

let markupIndex: ReturnType<typeof indexMarkup> | undefined;

function indexMarkup() {
  const { contributions } = webTypesSchema.parse(webTypes);
  const elements = new Map(contributions.html.elements.map((element) => [element.name, element]));
  const events = new Map(
    (contributions.js?.events ?? []).map((event) => [`on${event.name}`, event]),
  );
  return {
    elements,
    events,
  };
}

function markupTag({ name, elements }: { name: string; elements: ReturnType<typeof indexMarkup>["elements"] }) {
  const element = elements.get(name);
  return element === undefined
    ? undefined
    : {
        kind: SymbolKind.MARKUP_TAG,
        name,
        description: element.description ?? `The ${name} component.`,
        ...learnLink(element["doc-url"]),
      };
}

function markup({ kind, name, parent, owner }: SymbolContext) {
  markupIndex ??= indexMarkup();
  const { elements, events } = markupIndex;
  if (kind === SymbolKind.MARKUP_TAG) {
    return markupTag({
       name,
       elements 
    });
  }

  const isAttribute = kind === SymbolKind.MARKUP_ATTRIBUTE;
  if (!isAttribute) {
    return undefined;
  }

  const attributeName = name;
  const tag = owner ?? parent;
  const attribute = elements
    .get(tag ?? "")
    ?.attributes?.find((candidate) => candidate.name === attributeName);
  const event = attributeName === undefined ? undefined : events.get(attributeName);
  const source = attribute ?? event;
  if (source === undefined || attributeName === undefined) {
    return undefined;
  }

  const values = valueDocs(attribute?.values);
  const rawType = attribute?.value?.type;
  const syntax = typeof rawType === "string" ? rawType : undefined;
  const url = attribute?.["doc-url"];
  return {
    kind: SymbolKind.MARKUP_ATTRIBUTE,
    name: attributeName,
    ...(tag === undefined ? {} : { parent: tag }),
    description: source.description ?? `The ${attributeName} prop.`,
    ...(syntax === undefined ? {} : { syntax }),
    ...(values === undefined ? {} : { values }),
    ...learnLink(url),
  };
}

const GLYPH_URL = "https://learn.microsoft.com/windows/apps/design/style/segoe-fluent-icons-font";
const CODE_POINT_DIGITS = 4;

// `FluentGlyph.Save` and `SystemFont.SegoeUI` in a script: their value comes from the tables the library is built from
function memberOf<T>({ table, name }: {
  table: Readonly<Record<string, T>>;
  name: string;
}) {
  return Object.entries(table).find(([key]) => key === name)?.[1];
}

function enumMember({ kind, name, parent }: SymbolContext) {
  if (kind !== SymbolKind.SCRIPT_MEMBER) {
    return undefined;
  }

  const code = parent === "FluentGlyph" ? memberOf({
    table: FluentGlyph,
    name
  }) : undefined;
  if (code !== undefined) {
    const point = code.toString(16).toUpperCase().padStart(CODE_POINT_DIGITS, "0");
    return {
      kind,
      name,
      parent: "FluentGlyph",
      title: `FluentGlyph.${name}`,
      description: `The Segoe Fluent Icons glyph ${name}, code point U+${point}.`,
      ...learnLink(GLYPH_URL)
    };
  }

  const family = parent === "SystemFont" ? memberOf({
    table: SystemFont,
    name
  }) : undefined;
  if (family !== undefined) {
    return {
      kind,
      name,
      parent: "SystemFont",
      title: `SystemFont.${name}`,
      description: `The font family "${family}", which ships with Windows.`
    };
  }

  return undefined;
}

// What a prop whose declared type is one of these takes, shown on the attribute of a component of the user's own
// that has no docs for it (the type is read from that component's `Props`).
const PROP_TYPES = [
  {
    name: "GlyphInput",
    description:
      'An icon glyph: a Fluent name ("Save"), its code point (`FluentGlyph.Save`), code points to compose, or text.',
    url: "https://learn.microsoft.com/windows/apps/design/style/segoe-fluent-icons-font"
  },
  {
    name: "FontFamilyInput",
    description: "A font family name (a `SystemFont` member or any installed font) or a FontFamily.",
    url: "https://learn.microsoft.com/windows/windows-app-sdk/api/winrt/microsoft.ui.xaml.media.fontfamily"
  },
  {
    name: "BrushInput",
    description: "A color text (`#0078d4`), a theme brush name, an app brush key, or a Brush.",
    url: "https://learn.microsoft.com/windows/windows-app-sdk/api/winrt/microsoft.ui.xaml.media.brush"
  },
  {
    name: "GeometryInput",
    description: "Path data (`M0,0 L10,10`) or a Geometry.",
    url: "https://learn.microsoft.com/windows/windows-app-sdk/api/winrt/microsoft.ui.xaml.media.geometry"
  },
  {
    name: "ImageSourceInput",
    description: "A picture source: a URL, bytes, or an ImageSource.",
    url: "https://learn.microsoft.com/windows/windows-app-sdk/api/winrt/microsoft.ui.xaml.media.imagesource"
  },
  {
    name: "GridLengthInput",
    description: 'A grid track size: a number of pixels, "Auto", "*" or "2*".',
    url: "https://learn.microsoft.com/windows/windows-app-sdk/api/winrt/microsoft.ui.xaml.gridlength"
  }
] as const;

const propTypes = Object.fromEntries(
  PROP_TYPES.map(({ name, description, url }) => [
    name,
    {
       kind: SymbolKind.MARKUP_ATTRIBUTE,
       name,
       title: name,
       description,
       ...learnLink(url) 
    }
  ])
);

/** The documentation of everything winui-svelte adds to a file: its CSS properties and style keys, its components, their props and events. One table feeds hover, Ctrl+Q and completion rows. */
export const winuiDocs = defineSymbolDocs({
  symbols: cssProperties(),
  resolvers: [styleKey, markup, enumMember],
  types: propTypes,
});
