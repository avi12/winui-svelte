import { convertActiveFile } from "@/utils/convert/convert-commands.ts";
import { Command } from "@/utils/ids.ts";
import { defineCommand, Menu } from "vscode-svelte/entrypoints";

export default defineCommand({
  id: Command.CONVERT_FILE,
  title: "Convert winui-svelte Attributes to CSS in This File",
  shortcut: {
    key: "Ctrl+Alt+Shift+K",
    when: "editorTextFocus && resourceLangId == svelte"
  },
  menus: {
    [Menu.EDITOR_CONTEXT]: {
      when: "resourceLangId == svelte",
      group: "winuiSvelte"
    }
  },
  run: convertActiveFile
});
