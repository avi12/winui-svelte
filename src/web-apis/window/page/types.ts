import type { WindowHandle } from "#src/window/host/window-handle.js";

/** The states a window can be in: the web's fullscreen and Picture-in-Picture, and the overlapped window's. */
export const WindowState = {
  NORMAL: "normal",
  MINIMIZED: "minimized",
  MAXIMIZED: "maximized",
  FULLSCREEN: "fullscreen",
  COMPACT_OVERLAY: "compact-overlay"
} as const;

/** One of the values of `WindowState`. */
export type WindowState = (typeof WindowState)[keyof typeof WindowState];

/** What the page API reads of the window, all at once. */
export interface PageSnapshot {
  /** Shown and not minimized. */
  readonly isVisible: boolean;

  /** The display is on or dimmed; false when Windows turned it off, which makes the page `hidden` as well. */
  readonly isDisplayOn: boolean;

  /** How many times the machine has woken from sleep; each wake is a `freeze` and a `resume`. */
  readonly resumeCount: number;

  /** The window is the active one. */
  readonly isFocused: boolean;
  readonly state: WindowState;
  readonly title: string;
  readonly isClosed: boolean;
}

/** What the window tells the page API. */
export interface PageListener {
  /** Something about the window changed: read it again. */
  changed(): void;

  /** The user is closing the window; true keeps it open. */
  closing(): boolean;

  /** The window is gone. */
  closed(): void;
}

/** The window the page API stands for: the real one is a `WindowHandle`, the tests give their own. */
export interface PageBackend {
  read(): PageSnapshot;
  subscribe(listener: PageListener): () => void;
  setState(state: WindowState): void;
  setTitle(title: string): void;
  close(): void;
  open(url: string): void;
}

/** The part of a `WindowHandle` the page API uses: `bind:handle` on `<Window>` gives one. */
export type PageWindow = Pick<WindowHandle, "appWindow" | "close" | "maximize" | "minimize" | "restore" | "window">;
