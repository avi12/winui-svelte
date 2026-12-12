import { defineSettings, StorageScope } from "intellij-svelte/settings";

import { settingsSchema } from "#src/settings/settings-schema.ts";

/** The one typed object the settings page, the actions and every provider read; saved per project, as the Kotlin plugin did. */
export const settings = defineSettings({
  schema: settingsSchema,
  scope: StorageScope.PROJECT
});
