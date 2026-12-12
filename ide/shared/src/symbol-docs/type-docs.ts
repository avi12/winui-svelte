import { propHasLibraryType } from "winui-svelte-ide/editing/prop-types.ts";
import { SymbolKind } from "winui-svelte-ide/symbol-docs/doc-shapes.ts";
import type { DocContext, SymbolDoc } from "winui-svelte-ide/symbol-docs/doc-shapes.ts";

/** What the library's input types accept, by the name a prop of a user's component declares them with. */
const TYPE_DOCS: Readonly<Record<string, {
   description: string;
   example: string 
}>> = {
  GlyphInput: {
    description:
      "A Fluent icon: a name from `FluentGlyph` (`FluentGlyph.Accept`), the name as a string (`\"Accept\"`), or the character codes of a glyph in Segoe Fluent Icons.",
    example: `<Icon glyph={FluentGlyph.Accept} />`
  },
  FontFamilyInput: {
    description:
      "A font family: one of the library's font names (`\"Segoe UI\"`), any installed family as a string, or a `FontFamily`.",
    example: `<Text fontFamily="Segoe UI Variable" />`
  }
};

/** The names of the library input types a prop can be documented by. */
const INPUT_TYPE_NAMES = Object.keys(TYPE_DOCS);

/**
 * The library input type a prop of a user's component is declared with (`glyph: GlyphInput` in its `Props`, found by
 * the TypeScript API through aliases and wrappers), or `undefined`.
 *
 * @example
 * propInputType({ kind: "markup-attribute", name: "glyph", owner: "CardFrame", source }); // "GlyphInput"
 */
export function propInputType({ kind, name, owner, source }: DocContext) {
  const documentFile = source?.path;
  const isResolvable = kind === SymbolKind.MARKUP_ATTRIBUTE && owner !== undefined && source !== undefined && documentFile !== undefined;
  return isResolvable
    ? INPUT_TYPE_NAMES.find(inputType => propHasLibraryType({
        tag: owner,
        attribute: name,
        inputType,
        documentText: source.text,
        documentFile
      }))
    : undefined;
}

/**
 * What a library input type accepts, as the documentation of a prop declared with it that has none of its own.
 *
 * @example
 * inputTypeResolver({ typeName: "GlyphInput", context: { kind: "markup-attribute", name: "glyph", owner: "CardFrame" } })?.description;
 */
export function inputTypeResolver({ typeName, context: { name, owner } }: { typeName: string; context: DocContext }) {
  const doc = TYPE_DOCS[typeName];
  return doc === undefined
    ? undefined
    : {
        kind: SymbolKind.MARKUP_ATTRIBUTE,
        name,
        ...(owner === undefined ? {} : { owner }),
        title: `${name}: ${typeName}`,
        description: doc.description,
        example: doc.example
      } satisfies SymbolDoc;
}
