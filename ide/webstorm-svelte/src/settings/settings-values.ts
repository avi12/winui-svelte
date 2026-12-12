import { PreviewFeature } from "winui-svelte-ide/previews/css-previews.ts";
import type { MediaEnvironment } from "winui-svelte-ide/css/css-media.ts";

import type { PreviewSwitch } from "#src/settings/preview-switch.ts";
import type { WinuiSettings } from "#src/settings/settings-schema.ts";

/** Whether one preview is on: every preview is, until the user turns it off. */
export function isPreviewEnabled({ settings, preview }: { settings: WinuiSettings; preview: PreviewSwitch | PreviewFeature }) {
  return !settings.disabledPreviews.some(disabled => disabled === preview);
}

/** The CSS and layout previews that are on. */
export function enabledCssFeatures(settings: WinuiSettings) {
  return new Set(
    Object.values(PreviewFeature).filter(feature =>
      isPreviewEnabled({
        settings,
        preview: feature
      })
    )
  );
}

/** The window the `@media` answer assumes, never the OS. */
export function assumedEnvironment(settings: WinuiSettings) {
  return {
    theme: settings.mediaTheme,
    isReducedMotion: settings.isMediaReducedMotion,
    width: settings.mediaWidth,
    height: settings.mediaHeight
  } satisfies MediaEnvironment;
}
