import { ActionGroup, defineConfig } from "intellij-svelte/entrypoints";

import { MenuGroup } from "./src/menu-group.ts";

export const config = defineConfig({
  activeWhen: {
     dependsOn: "winui-svelte" 
  },
  actionGroups: [
    {
      id: MenuGroup.ID,
      text: "winui-svelte",
      parent: ActionGroup.CODE_MENU
    }
  ],
  manifest: {
    id: "dev.winui.svelte.next",
    name: "winui-svelte (Svelte)",
    vendor: {
      name: "Avi",
      url: "https://avi12.com"
    },
    description:
      "Previews and completes winui-svelte's Fluent icons, colors, fonts, resources and pictures in .svelte files, and turns a component's props into the CSS that sets the same value",
    version: "0.0.1"
  }
});
