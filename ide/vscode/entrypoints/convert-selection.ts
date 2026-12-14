import { runConvertSelection } from "@/utils/convert/convert-commands.ts";
import { Command } from "@/utils/ids.ts";
import { defineCommand, Menu } from "vscode-svelte/entrypoints";

export default defineCommand({
  id: Command.CONVERT_SELECTION,
  title: "Convert winui-svelte Attributes to CSS",
  shortcut: {
    key: "Ctrl+Alt+Shift+X",
    when: "filesExplorerFocus && !inputFocus"
  },
  menus: {
    [Menu.EXPLORER_CONTEXT]: {
      when: "explorerResourceIsFolder || resourceExtname == .svelte",
      group: "winuiSvelte"
    }
  },
  run: runConvertSelection
});
