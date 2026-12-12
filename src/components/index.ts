// The components: every WinUI control and value object, generated from its
// metadata, and the window.

export * from "./generated/index.ts";
export { default as Window } from "./hand-written/Window.svelte";
export type { WindowComponentProps } from "./hand-written/Window.d.svelte.ts";
export type { Group } from "./hand-written/items/grouping/grouping.ts";
export type { ListHandle } from "./hand-written/items/items-host.svelte.ts";
export { default as VisualStateGroups } from "./hand-written/visual-states/VisualStateGroups.svelte";
export type { VisualStateGroupsProps } from "./hand-written/visual-states/VisualStateGroups.d.svelte.ts";
export { default as Navigator } from "./hand-written/navigation/Navigator.svelte";
export type { NavigatorComponentProps } from "./hand-written/navigation/Navigator.d.svelte.ts";
export type {
  NavigatedEvent,
  NavigateOptions,
  NavigationEntry,
  NavigationPage,
  NavigatorHandle,
  PageComponent,
  PageTarget
} from "./hand-written/navigation/navigator-host.svelte.ts";
export { NavigationCacheMode, NavigationMode } from "./hand-written/navigation/navigation-stack.ts";
export { MoveDirection } from "./hand-written/items/grouping/reorder.ts";
export { FluentGlyph } from "./fluent-glyph.ts";
export type { FluentGlyphCode, FluentGlyphName, FluentGlyphValue } from "./fluent-glyph.ts";
export { SystemFont } from "./values/font-family-name.ts";
export type { FontFamilyName } from "./values/font-family-name.ts";
export { isColorText, ticksDate, ticksMilliseconds } from "./values/values.ts";
export type { ColorInput, ColorKeyword, ColorText, GridLengthText, HexColor } from "./values/values.ts";
export type {
  AppBrushes,
  BrushInput,
  EnumInput,
  FlagsInput,
  FontFamilyInput,
  GeometryInput,
  GlyphInput,
  GridLengthInput
} from "./convert.ts";
export type { ResourceRecordInput, ResourceValueInput } from "./elements/resource-record.ts";
export { installMedia } from "./elements/media.ts";
export { goToState, installXaml, resourceDictionaryOf, xamlOf } from "./xaml/xaml.ts";
export type { XamlSource } from "./xaml/xaml-source.ts";
export { XamlKind } from "./xaml/xaml-source.ts";
export type { CaptionButtonColors, IconShowOptions, TitleBarHeight, WindowPresentation, WindowRegion, WindowTheme } from "#src/window/appearance/chrome.js";
export type { CoverOptions } from "#src/window/placement/cover.js";
export type { DockDisplay, DockOptions } from "#src/window/placement/dock.js";
export type { SizeToContent, WindowAnchor } from "#src/window/placement/anchor.js";
export type { SizeUnit } from "#src/window/display/css-pixels.js";
export type { WindowHandle } from "#src/window/host/window-handle.js";
export type {
  WindowEvent,
  WindowEventArguments,
  WindowEventListener,
  WindowEventType
} from "#src/window/events/window-events.js";
export type { WindowBounds, WindowPlacement } from "#src/window/host/window-host.svelte.js";
export { default as SelectionOverlay } from "./hand-written/selection/SelectionOverlay.svelte";
export type { SelectionOverlayProps } from "./hand-written/selection/SelectionOverlay.d.svelte.ts";
