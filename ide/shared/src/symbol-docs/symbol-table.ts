import { cssPropertyDocs, cursorValueResolver, shadowModeResolver, styleKeyResolver, winuiValueResolver } from "winui-svelte-ide/symbol-docs/css-docs.ts";
import type { DocResolver, SymbolDoc, TypeDocResolver } from "winui-svelte-ide/symbol-docs/doc-shapes.ts";
import { inputTypeResolver, propInputType } from "winui-svelte-ide/symbol-docs/type-docs.ts";
import { enumMemberResolver } from "winui-svelte-ide/symbol-docs/script-docs.ts";
import { componentPropResolver } from "winui-svelte-ide/symbol-docs/web-types-docs.ts";

/**
 * The one table of winui-svelte symbols the IDE plugins document, derived from the library's own data: the values of
 * component props from `web-types.json` (the tags and props themselves the TypeScript hover documents), the `-winui-*` CSS properties and style keys from the CSS data and resources it
 * ships, and the members of its enums, glyphs and fonts. Hover and completion documentation read these entries.
 */
export function winuiSymbolTable() {
  const symbols: readonly SymbolDoc[] = cssPropertyDocs();
  const resolvers: readonly DocResolver[] = [componentPropResolver, styleKeyResolver, cursorValueResolver, shadowModeResolver, winuiValueResolver, enumMemberResolver];
  const typeResolvers: readonly TypeDocResolver[] = [inputTypeResolver];
  return {
    symbols,
    resolvers,
    propType: propInputType,
    typeResolvers
  };
}
