/** The kinds of symbol the IDE plugins document: the names `vscode-svelte` and `intellij-svelte` share. */
export const SymbolKind = {
  CSS_PROPERTY: "css-property",
  CSS_VALUE: "css-value",
  MARKUP_TAG: "markup-tag",
  MARKUP_ATTRIBUTE: "markup-attribute",
  MARKUP_ATTRIBUTE_VALUE: "markup-attribute-value",
  SCRIPT_MEMBER: "script-member"
} as const;

/** One of the kinds in `SymbolKind`. */
export type SymbolKind = typeof SymbolKind[keyof typeof SymbolKind];

/** One value a symbol takes. */
export interface ValueDoc {
  name: string;
  description?: string | undefined;
  url?: string | undefined;
  label?: string | undefined;
  /** The picture of the symbol as SVG, for a host that draws one beside the text. */
  picture?: string | undefined;
}

/** The documentation of one symbol, in the shape both IDE plugins take. */
export interface SymbolDoc {
  kind: SymbolKind;
  name: string;
  parent?: string | undefined;
  owner?: string | undefined;
  title?: string | undefined;
  syntax?: string | undefined;
  description: string;
  values?: readonly ValueDoc[] | undefined;
  expands?: string | undefined;
  example?: string | undefined;
  url?: string | undefined;
  label?: string | undefined;
  /** The picture of the symbol as SVG, for a host that draws one above the text. */
  picture?: string | undefined;
}

/** The text of a document and its file, for a resolver that reads what surrounds a symbol. */
export interface DocSource {
  text: string;
  path?: string | undefined;
}

/** What a resolver is asked about. */
export interface DocContext {
  kind: string;
  name: string;
  parent?: string | undefined;
  owner?: string | undefined;
  source?: DocSource | undefined;
}

/** A resolver: the documentation of the symbol, or undefined when it is not one it knows. */
export type DocResolver = (context: DocContext) => SymbolDoc | undefined;

/** The text of a documentation link to Microsoft's WinUI reference. */
export const WINUI_DOCS_LABEL = "WinUI documentation";

/** The documentation of a declared type name, for a prop of that type. */
export type TypeDocResolver = (where: { typeName: string; context: DocContext }) => SymbolDoc | undefined;
