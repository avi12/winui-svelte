import cssData from "../../../../src/css/validate/vscode-css-data.json" with { type: "json" };
import styleKeys from "../../../../src/css/winui-resources.g.json" with { type: "json" };
import { SymbolKind } from "winui-svelte-ide/symbol-docs/doc-shapes.ts";
import type { DocContext, SymbolDoc } from "winui-svelte-ide/symbol-docs/doc-shapes.ts";
import { cssPropertyLink, styleKeyLink } from "winui-svelte-ide/symbol-docs/learn-links.ts";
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
        description: `The WinUI Style \`${name}\`: the rule's declarations are set on top of its setters.`,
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
