import type { SizeToContent, WindowAnchor, WindowBounds, WindowSize } from "#src/window/placement/anchor.js";
import type { Backdrop } from "#src/window/appearance/backdrop.js";
import type { CaptionButtonColors, IconShowOptions, TitleBarHeight, WindowRegion } from "#src/window/appearance/chrome.js";
import type { WindowPresentation, WindowTheme } from "#src/window/appearance/chrome.js";
import type { CoverOptions } from "#src/window/placement/cover.js";
import type { SizeUnit } from "#src/window/display/css-pixels.js";
import type { WindowEvent, WindowEventListener } from "#src/window/events/window-events.js";
import type { WindowHandle } from "#src/window/host/window-handle.js";
import type { PictureSource } from "#src/winrt/picture-source.js";
import type { FrameworkElement } from "#src/winui.js";

// What <Window> (components/hand-written/Window.svelte) does: a native window
// around the component's content, kept in line with its props.

/**
 * Where the window opens, in device pixels; a size left out is the width or
 * height prop's.
 */
export interface WindowPlacement {
  x: number;
  y: number;
  width?: number;
  height?: number;
}

/** What a `<Window>` is told: its chrome, its size and limits, and what it reports back. */
export interface WindowProps {
  /** The text of the title bar and of the taskbar button. */
  title?: string | undefined;

  /** The material behind the content; none (the default) is the theme's color. */
  backdrop?: Backdrop | undefined;

  /**
   * Light, dark, or the system's (the default): the theme of the content and
   * of the caption buttons.
   */
  theme?: WindowTheme | undefined;

  /** The content runs up into the title bar. On by default with a `titleBar`. */
  extendsIntoTitleBar?: boolean | undefined;

  /**
   * The title bar's height, and the caption buttons': tall fits a search box
   * or tabs. It applies when the content extends into the title bar.
   */
  titleBarHeight?: TitleBarHeight | undefined;

  /**
   * Whether the title bar shows the window's icon, and opens the system menu
   * on a click on it; `hideIconAndSystemMenu` takes both away. The default
   * shows them.
   */
  iconShowOptions?: IconShowOptions | undefined;

  /** The colors of the minimize, maximize and close buttons. */
  captionButtons?: CaptionButtonColors | undefined;

  /**
   * Where a press drags the window, in device-independent pixels from the
   * window's top-left corner: a custom title bar's own areas. Without it the
   * `titleBar` snippet (or the system's title bar) is the drag area.
   */
  dragRegions?: readonly WindowRegion[] | undefined;

  /**
   * Parts of a drag area that take the pointer themselves (a search box in
   * the title bar), in device-independent pixels.
   */
  passthroughRegions?: readonly WindowRegion[] | undefined;

  /**
   * The part of the window's content that shows and takes the pointer, in
   * device-independent pixels from the content's top left; outside it the
   * desktop shows and clicks go through. Left out, all of the content shows.
   * It stays within the content, also when a window sized to its content
   * holds a frame larger than the content (`sizeToContent` with `anchor`),
   * so it never needs the window's size.
   */
  shownRegion?: WindowRegion | undefined;

  /** The path of an .ico file, for the title bar and the taskbar. */
  icon?: PictureSource;

  /**
   * Groups the process's windows on the taskbar (see `joinAppUserModel`). Read
   * once, before the window opens.
   */
  appUserModelId?: string;

  /**
   * The size, in `sizeUnit`s (device-independent pixels by default, the scale
   * of the window's display applied); the window opens at it and follows it
   * when it changes. Without them the window has the system's default size.
   */
  width?: number;
  /** The height, in `sizeUnit`s; see `width`. */
  height?: number;

  /**
   * What `width` and `height` count: `dip` (device-independent pixels, the
   * default) or `physical` (device pixels, the same on every display, so a
   * window ported from a native one keeps its exact size). A physical size is
   * applied again when the window lands on a display with another scale.
   */
  sizeUnit?: SizeUnit | undefined;

  /**
   * Which sides of the window follow its content: the content is measured
   * after every layout pass and the window is resized to it (frame included,
   * within the size limits) with one `AppWindow.MoveAndResize`, so a growing
   * content never flickers. A side that follows the content ignores the
   * `width` or `height` prop and the user's resizing. Windowed presentation
   * only; the default is `none`.
   */
  sizeToContent?: SizeToContent | undefined;

  /**
   * The corner that stays where it is when the window is sized to its content
   * (and when the scale changes the size): a window docked bottom-right whose
   * content grows taller grows upward. The default is `topLeft`.
   */
  anchor?: WindowAnchor | undefined;

  /** The least the user can resize to, in device-independent pixels. */
  minWidth?: number;
  /** The least height the user can resize to, in device-independent pixels. */
  minHeight?: number;

  /** The most the user can resize to, in device-independent pixels. */
  maxWidth?: number;
  /** The greatest height the user can resize to, in device-independent pixels. */
  maxHeight?: number;

  /**
   * No frame and no title bar: the window is only its content, as a pill, a
   * toast or a splash screen is. Windowed presentation only.
   */
  isBorderless?: boolean | undefined;

  /**
   * The taskbar button and the Alt+Tab entry. false hides both (the window
   * keeps running); the default shows them.
   */
  isShownInSwitchers?: boolean | undefined;

  /**
   * A tool window: no taskbar button and no Alt+Tab entry, from the first
   * frame. The same effect as `isShownInSwitchers={false}`, as a window style.
   */
  isToolWindow?: boolean | undefined;

  /**
   * false: a click never activates the window, and it never takes focus from
   * what the user is typing in (an overlay, a pill). The default activates.
   */
  isActivatable?: boolean | undefined;

  /**
   * The window is shown, so its page runs at full speed, and never seen: a
   * tool window that is not activatable, opens without taking focus and sits
   * clear of every display (left of the virtual screen). `placement` and
   * `width`/`height` give only the size. Dropped again, the window goes back
   * where it was. Not the same as `isHidden`: a hidden window is a hidden
   * page, and Chromium slows it down.
   */
  isParked?: boolean | undefined;

  /** Clicks go to whatever is behind the window. */
  isClickThrough?: boolean | undefined;

  /**
   * Screenshots, screen recordings and screen sharing show the window black
   * (or not at all).
   */
  isExcludedFromCapture?: boolean | undefined;

  /**
   * true opens the window without showing it, and hides it later; false (the
   * default) shows it. Showing it again gives it focus unless `activate` is
   * false.
   */
  isHidden?: boolean | undefined;

  /**
   * Clips the window to a rounded rectangle with this corner radius in
   * device-independent pixels: what is outside the corners shows the desktop.
   * The edge is not anti-aliased.
   */
  cornerRadius?: number | undefined;

  /** The window stays above the other windows. Windowed presentation only. */
  isAlwaysOnTop?: boolean | undefined;

  /**
   * Covers a display, or a rectangle of one (the options `handle.cover`
   * takes): the window is placed before it first shows, so it never flashes at
   * the wrong place or scale, and again whenever the display or the region
   * changes. It wins over `placement`, `stateKey` and centering, and is
   * ignored in a background run. A covering window also needs
   * `isBorderless` and `isResizable={false}`.
   */
  cover?: CoverOptions | undefined;

  /**
   * The window is placed by `cover` and visible, with the bounds applied in
   * device pixels: once when it first shows (after `isHidden` turns false, if
   * it opened hidden) and again after each new placement of a shown window.
   */
  oncovered?: ((bounds: WindowBounds) => void) | undefined;

  /**
   * In its frame (the default), full screen, or a small always-on-top overlay.
   * The size limits and the buttons below are for the windowed one, and are set
   * again when the window goes back to it.
   */
  presentation?: WindowPresentation | undefined;

  /** The user can resize the window by its edges; false fixes its size. */
  isResizable?: boolean | undefined;
  /** The window can be maximized; false hides and disables the maximize button. */
  isMaximizable?: boolean;
  /** The window can be minimized to the taskbar; false hides and disables the minimize button. */
  isMinimizable?: boolean;

  /**
   * Where it opens; without it the window opens centered on its display
   * (`isCentered={false}` leaves it where the system puts it).
   */
  placement?: WindowPlacement | null;
  /** The window opens centered on its display; false leaves it where the system puts it. */
  isCentered?: boolean;

  /**
   * Keeps the window where its user leaves it: a name (the same on every run)
   * under which its bounds, maximized or minimized state and presentation are
   * saved in the app's local data folder, and restored before the window first
   * shows, inside the work area of the nearest display (a display that is gone,
   * or a smaller one, never leaves it off screen; a changed scale resizes it to
   * match). The first run, and a file that is missing or unreadable, use
   * `placement` or the centered default. Read once, before the window opens.
   */
  stateKey?: string | undefined;

  /**
   * The window this one belongs to: it stays above it, and closes, minimizes
   * and restores with it. Read once, before the window opens.
   */
  owner?: WindowHandle | undefined;

  /**
   * Blocks the `owner` until this window closes. Needs an `owner`. Read once,
   * before the window opens.
   */
  isModal?: boolean | undefined;

  /**
   * false opens the window without taking focus from whatever the user is
   * doing (tests, captures, background starts). Read once.
   */
  activate?: boolean;

  /** The SDK's `Window.Activated`: the window was activated or deactivated. */
  onactivated?: WindowEventListener<"activated"> | undefined;

  /** The window became the active one (true) or lost that to another (false). */
  onactivechanged?: (isActive: boolean) => void;

  /**
   * The window is about to close (the user's close button, Alt+F4, or
   * `handle.close()`). `event.args.cancel = true`, as in WinUI,
   * `event.preventDefault()` or returning true keeps it open: ask the user,
   * then close it again from code. Anything else lets it close.
   */
  onclosing?: ((event: WindowEvent<"closing">) => boolean | void) | undefined;

  /** The SDK's `Window.Closed`. */
  onclosed?: WindowEventListener<"closed"> | undefined;

  /** The SDK's `AppWindow.Changed`: the position, size, presenter or visibility changed. */
  onchanged?: WindowEventListener<"changed"> | undefined;

  /** The SDK's `Window.SizeChanged`. */
  onsizechanged?: WindowEventListener<"sizechanged"> | undefined;

  /** The SDK's `Window.VisibilityChanged`. */
  onvisibilitychanged?: WindowEventListener<"visibilitychanged"> | undefined;

  /** The SDK's `AppWindow.Destroying`. */
  ondestroying?: WindowEventListener<"destroying"> | undefined;

  /**
   * The window's scale changed (it moved to a display with another DPI, or the
   * user changed the display's scale): device pixels per device-independent
   * pixel. The size limits and regions follow it.
   */
  onscalechanged?: (scale: number) => void;

  /**
   * The bounds the window opens with, then whenever it is moved or resized, by
   * the user or by code; in device pixels.
   */
  onboundschanged?: (bounds: WindowBounds) => void;
}

/** What `attachWindow` opens a window around, and how. */
export interface AttachOptions {
  content: FrameworkElement;
  props: WindowProps;
  titleBar: () => FrameworkElement | null;

  /** The size it opens at, in device pixels, where the width and height props do not say. */
  size?: WindowSize | undefined;
}
