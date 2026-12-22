// Every closed set of values a prop or an option takes, each one name for the
// value (`Backdrop.mica`) and its type (`Backdrop`): WinUI's enums from their
// own bindings modules, WinUI's theme brushes, and the package's own sets. Re-
// exports only, so an app bundles just the sets it imports and `import type`
// costs nothing.

export { LivePriority } from "./accessibility/live-priority.ts";
export { UiaControlType, UiaPatternName, UiaPropertyId } from "./automation/ids.ts";
export { ActivationKind } from "./app/activation/kinds.ts";
export { ProtectionScope } from "./security/protection-scope.ts";
export { ShellFailure } from "./app/shell/kinds.ts";
export { RestartCondition } from "./app/restart/restart-after-crash.ts";
export * from "./components/generated/enums.ts";
export { ExpressionKind } from "./composition/expression.ts";
export { MoveDirection } from "./components/hand-written/items/grouping/reorder.ts";
export { NavigationCacheMode, NavigationMode } from "./components/hand-written/navigation/navigation-stack.ts";
export { CookieSameSite } from "./messaging/web-view2/requests/cookies.ts";
export { PermissionKind, PermissionState } from "./messaging/web-view2/requests/policy.ts";
export { ProcessFailureKind } from "./messaging/web-view2/requests/recovery.ts";
export { ColorKeyword } from "./components/values/values.ts";
export { XamlKind } from "./components/xaml/xaml-source.ts";
export { ConnectedAnimationKind } from "./renderer/host/transition/connected-configuration.ts";
export { FocusKind } from "./renderer/host/element/focus-element.ts";
export { HotkeyModifier } from "./app/hotkeys/keys.ts";
export { IncrementalStatus } from "./incremental/state.ts";
export { KeyCode } from "./runtime/key-code.ts";
export { MenuItemKind, MenuLevel } from "./tray/menu/types.ts";
export { ImageMimeType, ImageOrientation, ResizeQuality } from "./web-apis/images/image-types.ts";
export { TrayGesture } from "./tray/events/click-detector.ts";
export { TrayBalloonIcon } from "./tray/tray-core.ts";
export { SizeToContent, WindowAnchor } from "./window/placement/anchor.ts";
export { SizeUnit } from "./window/display/css-pixels.ts";
export { Backdrop } from "./window/appearance/backdrop.ts";
export { IconShowOptions, TitleBarHeight, WindowPresentation, WindowTheme } from "./window/appearance/chrome.ts";
export { DockDisplay } from "./window/placement/dock.ts";
export { PickerLocation } from "./window/pickers.ts";
export { TaskbarFlashUntil, TaskbarProgressState } from "./window/taskbar/taskbar-calls.ts";
export { DialogButton, DialogResult } from "./web-apis/dialogs/dialog-types.ts";
export { BootstrapMode, RuntimeSource } from "./window/bootstrap/bootstrap-mode.ts";
export { AudioCategory } from "./media/audio-stream/category.ts";
