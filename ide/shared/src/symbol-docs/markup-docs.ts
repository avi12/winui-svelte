import { SymbolKind } from "winui-svelte-ide/symbol-docs/doc-shapes.ts";
import type { DocContext, SymbolDoc } from "winui-svelte-ide/symbol-docs/doc-shapes.ts";
import { learnApiUrl, learnLink } from "winui-svelte-ide/symbol-docs/learn-links.ts";
import { attributeOf, elementOf, propLinks, webEventOf } from "winui-svelte-ide/symbol-docs/web-types-docs.ts";

const GLYPH_PAGE = "https://learn.microsoft.com/windows/apps/design/style/segoe-fluent-icons-font";

/**
 * The page of a component tag, a prop (own or inherited) or a web event written as markup: its description, the values
 * of an enum prop each with its meaning, and the Learn links. For an editor whose own language service does not document
 * the tag; one that does (the TypeScript hover) leaves these out.
 */
export function markupResolver({ kind, name, parent, owner }: DocContext) {
  if (kind === SymbolKind.MARKUP_TAG) {
    const element = elementOf(name);
    return element === undefined ? undefined : {
      kind: SymbolKind.MARKUP_TAG,
      name,
      description: element.description ?? `The ${name} component.`,
      ...learnLink(element["doc-url"])
    } satisfies SymbolDoc;
  }

  const tag = owner ?? parent;
  const isAttribute = kind === SymbolKind.MARKUP_ATTRIBUTE && tag !== undefined;
  if (!isAttribute) {
    return undefined;
  }

  const attribute = attributeOf({
    tag,
    name
  });
  const event = webEventOf(name);
  const source = attribute ?? event;
  if (source === undefined) {
    return undefined;
  }

  const links = propLinks({
    tag,
    name
  });
  const type = attribute?.value?.type;
  return {
    kind: SymbolKind.MARKUP_ATTRIBUTE,
    name,
    parent: tag,
    description: source.description ?? `The ${name} prop.`,
    ...typeof type === "string" && {
       syntax: type 
    },
    ...attribute?.values !== undefined && {
      values: attribute.values.map(value => ({
        ...value,
        ...links.value
      }))
    },
    ...links.prop
  } satisfies SymbolDoc;
}

/** What a prop declared with one of the library's input types takes, by the type's name. */
export function propTypeDocs() {
  const types = [
    ["GlyphInput", 'An icon glyph: a Fluent name ("Save"), its code point (`FluentGlyph.Save`), code points to compose, or text.', GLYPH_PAGE],
    ["FontFamilyInput", "A font family name (a `SystemFont` member or any installed font) or a FontFamily.", learnApiUrl({ type: "Microsoft.UI.Xaml.Media.FontFamily" })],
    ["BrushInput", "A color text (`#0078d4`), a theme brush name, an app brush key, or a Brush.", learnApiUrl({ type: "Microsoft.UI.Xaml.Media.Brush" })],
    ["GeometryInput", "Path data (`M0,0 L10,10`) or a Geometry.", learnApiUrl({ type: "Microsoft.UI.Xaml.Media.Geometry" })],
    ["ImageSourceInput", "A picture source: a URL, bytes, or an ImageSource.", learnApiUrl({ type: "Microsoft.UI.Xaml.Media.ImageSource" })],
    ["GridLengthInput", 'A grid track size: a number of pixels, "Auto", "*" or "2*".', learnApiUrl({ type: "Microsoft.UI.Xaml.GridLength" })]
  ] as const;
  return Object.fromEntries(
           types.map(([name, description, url]) => [name, {
    kind: SymbolKind.MARKUP_ATTRIBUTE,
    name,
    title: name,
    description,
    ...learnLink(url)
  } satisfies SymbolDoc])
         );
}
