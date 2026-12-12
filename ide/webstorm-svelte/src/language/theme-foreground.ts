import { readThemeColors } from "intellij-svelte/ide";

const FALLBACK_FOREGROUND = "#808080";

/** The editor's text color, which an image drawn here cannot inherit; a neutral grey when the IDE cannot say. */
export async function themeForeground() {
  try {
    return (await readThemeColors()).foreground;
  } catch {
    return FALLBACK_FOREGROUND;
  }
}
