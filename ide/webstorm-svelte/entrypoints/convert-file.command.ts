import { ActionGroup, defineCommand } from "intellij-svelte/entrypoints";
import { Notification } from "intellij-svelte/web-apis";

import { convertFiles } from "#src/convert/convert-files.ts";
import { Notice } from "#src/convert/convert-actions.ts";
import { ideDocuments } from "#src/convert/document-host.ts";
import { MenuGroup } from "#src/menu-group.ts";
import { settings } from "#src/settings/settings-store.ts";

export default defineCommand({
  title: "Convert winui-svelte Attributes to CSS in This File",
  description:
    "Moves every prop of a winui-svelte component that CSS can set into the style block or a style: directive",
  menus: [ActionGroup.EDITOR_POPUP_MENU, MenuGroup.ID],
  enabledWhen: {
    hasEditor: true,
    filePatterns: ["*.svelte"]
  },
  shortcut: "Ctrl+Alt+Shift+K",
  async run({ path }) {
    const body = await convertFiles({
      files: path === null ? [] : [path],
      destination: settings.get().destination,
      documents: ideDocuments
    });
    new Notification(Notice.TITLE, { body });
  }
});
