import { offeredCursorShapes } from "winui-svelte-ide/completions/css-ide-data.ts";
import { cursorBigSvg, cursorMarkdown } from "winui-svelte-ide/previews/css-preview-cursor-svg.ts";
import cssData from "../../../../src/css/validate/vscode-css-data.json" with { type: "json" };
import styleKeys from "../../../../src/css/winui-resources.g.json" with { type: "json" };
import { SymbolKind } from "winui-svelte-ide/symbol-docs/doc-shapes.ts";
import type { DocContext, DocResolver, SymbolDoc } from "winui-svelte-ide/symbol-docs/doc-shapes.ts";
import { splitWords, styleKeyDescription } from "winui-svelte-ide/symbol-docs/style-keys.ts";
import type { NameWords } from "winui-svelte-ide/symbol-docs/style-keys.ts";
import { shadowModeMarkdown, shadowModeSvg } from "winui-svelte-ide/previews/shadow-mode-svg.ts";
import { cssPropertyLink, learnApiUrl, learnLink, styleKeyLink } from "winui-svelte-ide/symbol-docs/learn-links.ts";
import { controlDocUrl } from "winui-svelte-ide/symbol-docs/web-types-docs.ts";
import { winuiValueOf, winuiValueSentence } from "winui-svelte-ide/symbol-docs/winui-values.ts";
import { WINUI_ONLY_PROPERTIES } from "../../../../src/css/translate/shorthand/winui-only-properties.ts";
import { z } from "zod";

const WINUI_PREFIX = "-winui-";
const BASED_ON = "-winui-based-on";
const cssDataSchema = z.object({
  properties: z.array(
    z.object({
      name: z.string(),
      syntax: z.string().optional(),
      description: z.string().optional(),
      values: z
        .array(
          z.object({
            name: z.string(),
            description: z.string().optional()
          })
        )
        .optional()
    })
  )
});
const styleSchema = z.object({
  source: z.string(),
  Style: z.array(z.string())
});

/**
 * The `-winui-*` properties the library's CSS translation adds, with their grammar and values: from the CSS data it
 * ships, so the standard properties, which VS Code documents itself, are left out.
 */
export function cssPropertyDocs({ isStandardIncluded = false }: { isStandardIncluded?: boolean } = {}) {
  const ownByName = new Map(WINUI_ONLY_PROPERTIES.map(property => [property.name, property]));
  return cssDataSchema
    .parse(cssData)
    .properties.filter(property => isStandardIncluded || property.name.startsWith(WINUI_PREFIX))
    .map(property => {
      const own = ownByName.get(property.name);
      const values = own?.values ?? property.values;
      return {
        kind: SymbolKind.CSS_PROPERTY,
        name: property.name,
        description: own?.description ?? property.description ?? `A winui-svelte property.`,
        ...cssPropertyLink(property.name),
        ...property.syntax !== undefined && {
           syntax: property.syntax 
        },
        ...values !== undefined && {
           values 
        },
        ...own?.example !== undefined && {
           example: own.example 
        }
      } satisfies SymbolDoc;
    });
}

/** The style keys a rule can be based on, such as `BodyTextBlockStyle`, as the values of `-winui-based-on`; a word that is none says the build rejects it. */
export function styleKeyResolverOf(words: NameWords) {
  return ({ kind, name, parent }: DocContext) => styleKeyDoc({
    kind,
    name,
    parent,
    words
  });
}

/** The style key resolver with the words a name splits into where `intellij-svelte/language` is out of reach. */
export const styleKeyResolver = styleKeyResolverOf(splitWords);

function styleKeyDoc({ kind, name, parent, words }: DocContext & { words: NameWords }) {
  const isStyleValue = kind === SymbolKind.CSS_VALUE && parent === BASED_ON;
  if (!isStyleValue) {
    return undefined;
  }

  const { source, Style: known } = styleSchema.parse(styleKeys);
  const isKnown = known.includes(name);
  return {
    kind: SymbolKind.CSS_VALUE,
    name,
    parent: BASED_ON,
    title: isKnown ? `${name} (WinUI style)` : name,
    description: isKnown
      ? styleKeyDescription({
        name,
        words
      }) ?? ""
      : `Not a style ${source} defines; the build rejects it. A key looks like BodyTextBlockStyle.`,
    ...isKnown && {
       expands: `the setters of ${name}, then this rule's declarations` 
    },
    ...styleKeyLink({
      key: name,
      controlUrl: controlDocUrl
    })
  } satisfies SymbolDoc;
}

/**
 * A web keyword that has a WinUI 3 name, such as `cursor: move`: says both names and links the page that lists the
 * WinUI one, which the hover puts in one footer row after the MDN page.
 */
export function winuiValueResolver({ kind, name, parent }: DocContext) {
  const isValueOfProperty = kind === SymbolKind.CSS_VALUE && parent !== undefined;
  const winui = isValueOfProperty ? winuiValueOf({
     property: parent,
     value: name 
  }) : undefined;
  return winui === undefined || parent === undefined
    ? undefined
    : {
        kind: SymbolKind.CSS_VALUE,
        name,
        parent,
        title: `${parent}: ${name}`,
        description: winuiValueSentence({
          property: parent,
          value: name
        }) ?? "",
        url: winui.url,
        label: winui.label
      } satisfies SymbolDoc;
}

const CURSOR = "cursor";
const MDN_CURSOR = "https://developer.mozilla.org/docs/Web/CSS/cursor";

/**
 * A `cursor` keyword, drawn: the cursor (or, for a keyword WinUI cannot show, what the web shows and that WinUI lacks
 * it), with the WinUI page of its shape when it has one and MDN's page otherwise. Ahead of `winuiValueResolver`, whose
 * page this keeps, so a cursor's popup carries its picture.
 */
export function cursorValueResolver({ kind, name, parent }: DocContext) {
  const isCursorValue = kind === SymbolKind.CSS_VALUE && parent === CURSOR;
  const shape = isCursorValue ? offeredCursorShapes().get(name) : undefined;
  const markdown = shape === undefined ? undefined : cursorMarkdown({
    keyword: name,
    shape
  });
  if (markdown === undefined) {
    return undefined;
  }

  const winui = winuiValueOf({
    property: CURSOR,
    value: name
  });
  return {
    kind: SymbolKind.CSS_VALUE,
    name,
    parent: CURSOR,
    title: `${CURSOR}: ${name}`,
    description: markdown,
    picture: cursorBigSvg({
      keyword: name,
      shape
    }),
    url: winui?.url ?? MDN_CURSOR,
    label: winui?.label ?? "MDN: cursor"
  } satisfies SymbolDoc;
}

const SHADOW = "-winui-shadow";
const SHADOW_PICTURE_SIZE = 72;
const SHADOW_PAGES = new Map([
  ["theme", learnApiUrl({ type: "Microsoft.UI.Xaml.Media.ThemeShadow" })],
  ["composition", learnApiUrl({ type: "Microsoft.UI.Composition.DropShadow" })]
]);

/** A `-winui-shadow` mode, drawn: how the shadow is made, with the page of the WinUI shadow it uses. */
export function shadowModeResolver({ kind, name, parent }: DocContext) {
  const isShadowMode = kind === SymbolKind.CSS_VALUE && parent === SHADOW;
  const markdown = isShadowMode ? shadowModeMarkdown(name) : undefined;
  const hasNoPicture = markdown === undefined;
  return hasNoPicture ? undefined : {
    kind: SymbolKind.CSS_VALUE,
    name,
    parent: SHADOW,
    title: `${SHADOW}: ${name}`,
    description: markdown,
    picture: shadowModeSvg({
      mode: name,
      size: SHADOW_PICTURE_SIZE
    }),
    ...learnLink(SHADOW_PAGES.get(name))
  } satisfies SymbolDoc;
}

const LEADING_IMAGE = /^!\[[^\]]*\]\(data:[^)]+\)\s*(?:\*\*[^*]+\*\*\s*)?/u;

/**
 * The same resolver for a host that draws `picture` itself: the markdown image the description starts with is left out,
 * so the picture shows once.
 */
export function withPictureApart(resolve: DocResolver) {
  return (context: DocContext) => {
    const doc = resolve(context);
    const hasPicture = doc?.picture !== undefined;
    return doc === undefined || !hasPicture ? doc : {
      ...doc,
      description: doc.description.replace(LEADING_IMAGE, "")
    };
  };
}
