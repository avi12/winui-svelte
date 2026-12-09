import { createLightReader, PersonalizeValue } from "#src/tray/personalize.js";
import { type ThemedIconExtra, TrayExtraKind } from "./tray-extras.ts";

/**
 * The extra that lets a tray icon's `icon` be `{ forLightTaskbar, forDarkTaskbar }`: pass it in `extras`
 * and the picture follows the taskbar's theme. Without it the registry read is not in the bundle.
 */
export const themedIcon: ThemedIconExtra = {
  kind: TrayExtraKind.THEMED_ICON,
  createReader() {
    return createLightReader({
      value: PersonalizeValue.TASKBAR_IS_LIGHT,
      isLightWhenMissing: false
    });
  }
};
