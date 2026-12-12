import { ActionGroup, defineAction } from "intellij-svelte/entrypoints";
import { Notification } from "intellij-svelte/web-apis";

import { convertFiles } from "#src/convert/convert-files.ts";
import { Notice } from "#src/convert/convert-actions.ts";
import { ideDocuments } from "#src/convert/document-host.ts";
import { MenuGroup } from "#src/menu-group.ts";
import { settings } from "#src/settings/settings-store.ts";

export const action = defineAction({
  text: "Convert winui-svelte Attributes to CSS in This File",
  description:
    "Moves every prop of a winui-svelte component that CSS can set into the style block or a style: directive",
  group: [ActionGroup.EDITOR_POPUP_MENU, MenuGroup.ID],
  enabledWhen: {
    hasEditor: true,
    filePatterns: ["*.svelte"]
  },
  shortcut: "control alt shift K",
  async run({ path }) {
    const body = await convertFiles({
      files: path === null ? [] : [path],
      destination: settings.get().destination,
      documents: ideDocuments
    });
    new Notification(Notice.TITLE, { body });
  }
});
