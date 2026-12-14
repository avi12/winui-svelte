import { isWinuiFile } from "winui-svelte-ide/editing/winui-project.ts";
import { defineCursors } from "vscode-svelte/entrypoints";

// WinUI ships no cursor images of its own (its cursors are the `InputSystemCursorShape` names, which css-previews
// draws), so the table is empty: `cursor: url(file.cur) x y, fallback` in a WinUI project's styles gets the image,
// its hotspot and the fallback in the hover and before the value
export default defineCursors({
  cursors: {},
  when: ({ uri: { fsPath } }) => isWinuiFile(fsPath)
});
