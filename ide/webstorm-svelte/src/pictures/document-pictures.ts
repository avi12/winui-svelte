import { resolvedPictures } from "winui-svelte-ide/pictures/picture-resolve.ts";
import type { LanguageDocument } from "intellij-svelte/entrypoints";

import { useProjectTypeScript } from "#src/language/project-typescript.ts";
import { remotePictures } from "#src/pictures/remote-pictures.ts";
import { PreviewSwitch } from "#src/settings/preview-switch.ts";
import type { WinuiSettings } from "#src/settings/settings-schema.ts";
import { isPreviewEnabled } from "#src/settings/settings-values.ts";

const MARKUP_EXTENSION = ".svelte";

/**
 * The pictures a file names, each loaded; none while the picture preview is off. The attributes of a Svelte file
 * and the keys of any script both count.
 */
export async function picturesOf({ document, settings }: { document: LanguageDocument; settings: WinuiSettings }) {
  const isOn = isPreviewEnabled({
    settings,
    preview: PreviewSwitch.PICTURE
  });
  if (!isOn) {
    return [];
  }

  useProjectTypeScript(document.path);
  return resolvedPictures({
    text: document.text,
    file: document.path,
    isRemoteEnabled: settings.isRemotePicturesEnabled,
    remote: remotePictures(),
    isMarkup: document.path.endsWith(MARKUP_EXTENSION)
  });
}
