import { createThumbnailToolbarNative } from "./native.ts";
import type { PictureSource } from "#src/winrt/picture-source.js";

// A window's thumbnail toolbar. The shell takes the buttons once and then only lets them be changed, so
// every slot is added at the start and the ones not asked for are hidden.

const SLOT_COUNT = 7;
const MAXIMUM_TITLE_CHARACTERS = 259;
const CLICK_EVENT = "click";

/** The THUMBBUTTONFLAGS a button takes. */
const ThumbnailButtonFlag = {
  ENABLED: 0,
  DISABLED: 0x1,
  DISMISS_ON_CLICK: 0x2,
  HIDDEN: 0x8
} as const;

/** One button under the window's taskbar thumbnail, in the shape of a notification action. */
export interface ThumbnailButton {
  /** The name a click reports; unique among the buttons. */
  readonly action: string;

  /** The tooltip, 259 characters at most. */
  readonly title: string;

  /** The path of an .ico file. */
  readonly icon: PictureSource;

  /** False greys the button out; true by default. */
  readonly isEnabled?: boolean;

  /** True closes the thumbnail when the button is clicked; false by default. */
  readonly shouldDismissOnClick?: boolean;
}

/** A button as the shell takes it, in its slot; `icon` null leaves the slot's icon as it is. */
export interface ThumbnailButtonSlot {
  readonly icon: string | null;
  readonly title: string;
  readonly flags: number;
}

/** The window and shell calls a thumbnail toolbar makes; a test stands in for Windows. */
export interface ThumbnailToolbarBackend {
  /** Hears the window's clicks (by slot) and its taskbar button being made; returns what stops it. */
  listen(options: {
    hwnd: bigint;
    onClick: (slot: number) => void;
    onTaskbarButtonCreated: () => void;
  }): () => void;

  /** Adds the slots, or updates them once `isAdded`. */
  apply(options: {
    hwnd: bigint;
    buttons: readonly ThumbnailButtonSlot[];
    isAdded: boolean;
  }): void;
}

/** The `click` event of a thumbnail toolbar. */
export class ThumbnailButtonClickEvent extends Event {
  /** The `action` of the button clicked. */
  readonly action: string;

  constructor({ action }: {
    readonly action: string;
  }) {
    super(CLICK_EVENT);
    this.action = action;
  }
}

function checkButtons(buttons: readonly ThumbnailButton[]) {
  const isTooMany = buttons.length > SLOT_COUNT;
  if (isTooMany) {
    throw new RangeError(`a thumbnail toolbar holds ${SLOT_COUNT} buttons at most`);
  }

  const actions = new Set(buttons.map(button => button.action));
  const isRepeated = actions.size !== buttons.length;
  if (isRepeated) {
    throw new TypeError("every thumbnail button needs an action of its own");
  }

  const isTooLong = buttons.some(button => button.title.length > MAXIMUM_TITLE_CHARACTERS);
  if (isTooLong) {
    throw new RangeError(`a thumbnail button title holds ${MAXIMUM_TITLE_CHARACTERS} characters at most`);
  }
}

function slotOf(button: ThumbnailButton | undefined) {
  if (!button) {
    return {
      icon: null,
      title: "",
      flags: ThumbnailButtonFlag.HIDDEN
    };
  }

  const { icon, title, isEnabled = true, shouldDismissOnClick = false } = button;
  const enabled = isEnabled ? ThumbnailButtonFlag.ENABLED : ThumbnailButtonFlag.DISABLED;
  const dismiss = shouldDismissOnClick ? ThumbnailButtonFlag.DISMISS_ON_CLICK : ThumbnailButtonFlag.ENABLED;
  return {
    icon,
    title,
    flags: enabled | dismiss
  };
}

/**
 * The buttons under one window's taskbar thumbnail. A click is a `click` event (a
 * `ThumbnailButtonClickEvent`), heard while `runWindow`'s message pump runs. Call it on the UI thread.
 */
export class ThumbnailToolbar extends EventTarget {
  /** Called for each click, after the `click` listeners added before it. */
  onclick: ((event: ThumbnailButtonClickEvent) => void) | null = null;

  private readonly hwnd: bigint;
  private readonly backend: ThumbnailToolbarBackend;
  private readonly stopListening: () => void;
  private buttons: readonly ThumbnailButton[] = [];
  private isAdded = false;
  private isClosed = false;

  constructor({ hwnd, backend }: {
    hwnd: bigint;
    backend: ThumbnailToolbarBackend;
  }) {
    super();
    this.hwnd = hwnd;
    this.backend = backend;
    this.stopListening = backend.listen({
      hwnd,
      onClick: slot => this.click(slot),
      // Explorer made the window's button anew (it restarted), so the buttons have to be added again.
      onTaskbarButtonCreated: () => {
        if (this.isAdded) {
          this.isAdded = false;
          this.apply();
        }
      }
    });
    this.addEventListener(CLICK_EVENT, event => {
      if (event instanceof ThumbnailButtonClickEvent) {
        this.onclick?.(event);
      }
    });
  }

  /**
   * Shows these buttons, left to right, instead of the ones shown; an empty list hides them all. Call it
   * once the window is on the taskbar.
   *
   * @param buttons - Seven at most.
   * @throws {RangeError} When there are more than seven, or a title is too long.
   * @throws {TypeError} When two buttons share an action.
   * @throws {Error} When the toolbar is closed, an icon cannot be loaded or the shell refuses.
   */
  setButtons(buttons: readonly ThumbnailButton[]) {
    if (this.isClosed) {
      throw new Error("the thumbnail toolbar is closed");
    }

    checkButtons(buttons);
    this.buttons = [...buttons];
    this.apply();
  }

  /** Hides the buttons and stops hearing clicks. It is final: the shell adds a window's toolbar once. */
  close() {
    if (this.isClosed) {
      return;
    }

    if (this.isAdded) {
      this.setButtons([]);
    }

    this.isClosed = true;
    this.stopListening();
  }

  private apply() {
    this.backend.apply({
      hwnd: this.hwnd,
      buttons: Array.from({ length: SLOT_COUNT }, (_, iSlot) => slotOf(this.buttons[iSlot])),
      isAdded: this.isAdded
    });
    this.isAdded = true;
  }

  private click(slot: number) {
    const action = this.buttons[slot]?.action;
    const isShown = action !== undefined;
    if (isShown) {
      this.dispatchEvent(new ThumbnailButtonClickEvent({ action }));
    }
  }
}

/**
 * A window's thumbnail toolbar over the real shell. A window has one; x64 only.
 *
 * @param hwnd - The window's handle (`appWindow.id.value`), made by the calling thread.
 * @returns The toolbar, empty until `setButtons`.
 */
export function createThumbnailToolbar(hwnd: bigint) {
  return new ThumbnailToolbar({
    hwnd,
    backend: createThumbnailToolbarNative()
  });
}
