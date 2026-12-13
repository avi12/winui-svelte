import { offeredCursorShapes } from "winui-svelte-ide/completions/css-ide-data.ts";
import { cursorMarkdown } from "winui-svelte-ide/previews/css-preview-cursor-svg.ts";
import cssData from "../../../../src/css/validate/vscode-css-data.json" with { type: "json" };
import styleKeys from "../../../../src/css/winui-resources.g.json" with { type: "json" };
import { SymbolKind } from "winui-svelte-ide/symbol-docs/doc-shapes.ts";
import type { DocContext, SymbolDoc } from "winui-svelte-ide/symbol-docs/doc-shapes.ts";
import { styleKeyDescription } from "winui-svelte-ide/symbol-docs/style-keys.ts";
import { shadowModeMarkdown } from "winui-svelte-ide/previews/shadow-mode-svg.ts";
import { cssPropertyLink, learnApiUrl, learnLink, styleKeyLink } from "winui-svelte-ide/symbol-docs/learn-links.ts";
import { controlDocUrl } from "winui-svelte-ide/symbol-docs/web-types-docs.ts";
import { winuiValueOf, winuiValueSentence } from "winui-svelte-ide/symbol-docs/winui-values.ts";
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
const styleSchema = z.object({ Style: z.array(z.string()) });

/**
 * The `-winui-*` properties the library's CSS translation adds, with their grammar and values: from the CSS data it
 * ships, so the standard properties, which VS Code documents itself, are left out.
 */
export function cssPropertyDocs() {
  return cssDataSchema
    .parse(cssData)
    .properties.filter(property => property.name.startsWith(WINUI_PREFIX))
    .map(property => ({
      kind: SymbolKind.CSS_PROPERTY,
      name: property.name,
      description: property.description ?? `A winui-svelte property.`,
      ...cssPropertyLink(property.name),
      ...(property.syntax === undefined ? {} : { syntax: property.syntax }),
      ...(property.values === undefined ? {} : { values: property.values })
    }) satisfies SymbolDoc);
}

/** The style keys a rule can be based on, such as `BodyTextBlockStyle`, as the values of `-winui-based-on`. */
export function styleKeyResolver({ kind, name, parent }: DocContext) {
  const isStyleKey =
    kind === SymbolKind.CSS_VALUE && parent === BASED_ON && styleSchema.parse(styleKeys).Style.includes(name);
  return isStyleKey
    ? {
        kind: SymbolKind.CSS_VALUE,
        name,
        parent: BASED_ON,
        title: `${BASED_ON}: ${name}`,
        description: styleKeyDescription(name) ?? "",
        ...styleKeyLink({
          key: name,
          controlUrl: controlDocUrl
        })
      }
    : undefined;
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
    url: winui?.url ?? MDN_CURSOR,
    label: winui?.label ?? "MDN: cursor"
  } satisfies SymbolDoc;
}

const SHADOW = "-winui-shadow";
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
    ...learnLink(SHADOW_PAGES.get(name))
  } satisfies SymbolDoc;
}
