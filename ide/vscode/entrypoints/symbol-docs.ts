import { isWinuiFile } from "winui-svelte-ide/editing/winui-project.ts";
import { winuiSymbolTable } from "winui-svelte-ide/symbol-docs/symbol-table.ts";
import { defineSymbolDocs, SymbolKind } from "vscode-svelte/entrypoint";

const LANGUAGES = ["svelte", "typescript", "javascript"];

// Stylesheets are not listed: VS Code's CSS server reads `contributes.css.customData` for their rows and hover
// The one table of winui-svelte symbols: the hover and the documentation of the Svelte language server's rows read it
export default defineSymbolDocs({
  selector: LANGUAGES,
  ...winuiSymbolTable(),
  // The Svelte server lists none of the values of `-winui-*` properties in a `<style>` block (it reads no `css.customData`)
  complete: [SymbolKind.CSS_VALUE],
  when: ({ uri: { fsPath } }) => isWinuiFile(fsPath)
});
