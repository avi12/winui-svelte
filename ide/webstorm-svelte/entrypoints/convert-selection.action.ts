import { ActionGroup, defineAction } from "intellij-svelte/entrypoints";
import { Notification } from "intellij-svelte/web-apis";

import { convertSelectedFiles, Notice } from "#src/convert/convert-actions.ts";
import { ideDocuments } from "#src/convert/document-host.ts";
import { MenuGroup } from "#src/menu-group.ts";
import { settings } from "#src/settings/settings-store.ts";

export const action = defineAction({
  text: "Convert winui-svelte Attributes to CSS",
  description: "Converts the selected Svelte files, and the Svelte files in the selected folders",
  group: [ActionGroup.PROJECT_VIEW_POPUP_MENU, MenuGroup.ID],
  enabledWhen: {
     hasSelectedFiles: true 
  },
  shortcut: "control alt shift X",
  async run({ selectedPaths }) {
    const body = await convertSelectedFiles({
      selectedPaths,
      destination: settings.get().destination,
      documents: ideDocuments
    });
    new Notification(Notice.TITLE, { body });
  }
});
