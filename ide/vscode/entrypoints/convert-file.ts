import { convertActiveFile } from "@/utils/convert/convert-commands.ts";
import { Command } from "@/utils/ids.ts";
import { defineCommand, Menu } from "vscode-svelte/entrypoint";

export default defineCommand({
  command: Command.CONVERT_FILE,
  title: "Convert winui-svelte Attributes to CSS in This File",
  keybinding: {
    key: "ctrl+alt+shift+k",
    when: "editorTextFocus && resourceLangId == svelte"
  },
  menus: {
    [Menu.EDITOR_CONTEXT]: {
      when: "resourceLangId == svelte",
      group: "winuiSvelte"
    }
  },
  callback: convertActiveFile
});
