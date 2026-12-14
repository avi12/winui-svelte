import { defineSymbolDocs, nameToWords } from "intellij-svelte/language";

import { cssPropertyDocs, cursorValueResolver, shadowModeResolver, styleKeyResolverOf, withPictureApart } from "winui-svelte-ide/symbol-docs/css-docs.ts";
import { markupResolver, propTypeDocs } from "winui-svelte-ide/symbol-docs/markup-docs.ts";
import { enumMemberResolver } from "winui-svelte-ide/symbol-docs/script-docs.ts";

/**
 * The documentation of everything winui-svelte adds to a file, composed by the shared module (the resolvers VS Code
 * reads too); the markup pages are WebStorm's alone, since VS Code's TypeScript hover documents them. One table feeds
 * hover, Ctrl+Q and completion rows.
 */
export const winuiDocs = defineSymbolDocs({
  symbols: cssPropertyDocs({ isStandardIncluded: true }),
  resolvers: [styleKeyResolverOf(nameToWords), withPictureApart(cursorValueResolver), withPictureApart(shadowModeResolver), markupResolver, enumMemberResolver],
  types: propTypeDocs()
});
