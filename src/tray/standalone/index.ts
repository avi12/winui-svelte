export type { LaunchOptions } from "#src/app/instance/activate.js";
export { activateInstance, activateOrLaunch, launchApp } from "#src/app/instance/activate.js";
export { MenuColorScheme } from "./menu/menu-theme.ts";
export type { NativeChoice, NativeMenu } from "./native.ts";
export { resolveMenu } from "#src/tray/menu/resolve/resolve.js";
export type { MenuResolver } from "#src/tray/menu/resolve/resolve-lite.js";
export { MenuItemKind, MenuLevel } from "#src/tray/menu/types.js";
export type { MenuIcon, MenuIconPair, MenuIconTinted, MenuItem, MenuProfile } from "#src/tray/menu/types.js";
export type {
  StandaloneTrayOptions,
  StandaloneTraySeams
} from "./standalone-tray.ts";
export { createStandaloneTray } from "./standalone-tray.ts";
export { balloons } from "#src/tray/icon/balloons.js";
export { bounds } from "#src/tray/events/bounds.js";
export { menuIcons } from "./menu/menu-icons.ts";
export { themedIcon } from "#src/tray/icon/themed-icon.js";
export type {
  BalloonsExtra,
  BoundsExtra,
  MenuIconCalls,
  MenuIconsExtra,
  ThemedIconExtra,
  TrayExtra,
  TrayHandle
} from "#src/tray/icon/tray-extras.js";
export type { BalloonOptions, TrayIconImage, TrayScheduler } from "#src/tray/tray-core.js";
export { TrayBalloonIcon } from "#src/tray/tray-core.js";
export type { TrayPointerEvent } from "#src/tray/events/click-detector.js";
export { TrayGesture } from "#src/tray/events/click-detector.js";
export type { TrayEntrypoint } from "./define-tray.ts";
export { defineTray } from "./define-tray.ts";
