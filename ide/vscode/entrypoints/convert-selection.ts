import { runConvertSelection } from "@/utils/convert/convert-commands.ts";
import { Command } from "@/utils/ids.ts";
import { defineCommand, Menu } from "vscode-svelte/entrypoint";

export default defineCommand({
  command: Command.CONVERT_SELECTION,
  title: "Convert winui-svelte Attributes to CSS",
  keybinding: {
    key: "ctrl+alt+shift+x",
    when: "filesExplorerFocus && !inputFocus"
  },
  menus: {
    [Menu.EXPLORER_CONTEXT]: {
      when: "explorerResourceIsFolder || resourceExtname == .svelte",
      group: "winuiSvelte"
    }
  },
  callback: runConvertSelection
});
