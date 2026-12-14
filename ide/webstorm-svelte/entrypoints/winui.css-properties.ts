import { defineCssProperties } from "intellij-svelte/entrypoints";
import { resourceDescription } from "winui-svelte-ide/resources/resource-description.ts";
import { resourceSyntaxOf, winuiResources } from "winui-svelte-ide/resources/resource-table.ts";

import { settings } from "#src/settings/settings-store.ts";

export const cssProperties = defineCssProperties({
  filePatterns: ["*.{svelte,css,pcss}"],
  properties: () =>
    winuiResources().map(resource => ({
      name: resource.property,
      syntax: resourceSyntaxOf(resource),
      light: resource.light ?? resource.value,
      dark: resource.dark === resource.light ? undefined : resource.dark,
      description: resourceDescription(resource)
    })),
  hasValueHints: () => settings.get().isResourceHintsEnabled
});
