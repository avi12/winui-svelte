import { libraryComponentsOf } from "winui-svelte-ide/editing/library-components.ts";
import { importInsertOf } from "winui-svelte-ide/editing/script-import.ts";
import { isWinuiFile } from "winui-svelte-ide/editing/winui-project.ts";
import { defineSurround } from "vscode-svelte/entrypoints";

const WINDOWS_EOL = 2;

export default defineSurround({
  async components({ uri: { fsPath } }) {
    const isWinui = await isWinuiFile(fsPath);
    return isWinui ? libraryComponentsOf(fsPath) : [];
  },
  insertImport: (document, request) => importInsertOf({
    text: document.getText(),
    eol: document.eol === WINDOWS_EOL ? "\r\n" : "\n",
    request
  })
});
