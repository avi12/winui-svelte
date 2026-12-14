import { isWinuiFile } from "winui-svelte-ide/editing/winui-project.ts";
import { winuiSymbolTable } from "winui-svelte-ide/symbol-docs/symbol-table.ts";
import { defineSymbolDocs, SymbolKind } from "vscode-svelte/entrypoints";

const LANGUAGES = ["svelte", "typescript", "javascript", "css", "scss", "less"];

// In a stylesheet the framework adds a row only for a value VS Code's own CSS service does not list (`-winui-*`)
// The one table of winui-svelte symbols: the hover and the documentation of the Svelte language server's rows read it
export default defineSymbolDocs({
  languages: LANGUAGES,
  ...winuiSymbolTable(),
  // The Svelte server lists none of the values of `-winui-*` properties in a `<style>` block (it reads no `css.customData`)
  complete: [SymbolKind.CSS_VALUE],
  when: ({ uri: { fsPath } }) => isWinuiFile(fsPath)
});
