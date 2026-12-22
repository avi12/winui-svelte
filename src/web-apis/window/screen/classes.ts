import type { DisplayAreaInfo, DisplayMonitorInfo, DisplaySource } from "#src/devices/display/display.js";
import { DomErrorName, domException } from "#src/web-apis/events/dom-exception.js";
import { HandlerEventTarget } from "#src/web-apis/events/event-handlers.js";

export const BASE_DPI = 96;

const COLOR_DEPTH = 24;

/** The `type` of a `ScreenOrientation`. */
export const OrientationType = {
  LANDSCAPE_PRIMARY: "landscape-primary",
  PORTRAIT_PRIMARY: "portrait-primary"
} as const;

/** One of the values of `OrientationType`. */
export type OrientationType = (typeof OrientationType)[keyof typeof OrientationType];

/** Stands between `screen` and Windows; the tests give their own. */
export interface ScreenBackend {
  /** The display areas in physical pixels, and the events that change them. */
  readonly source: DisplaySource;

  /** Device pixels per CSS pixel. */
  scale(): number;

  /** What the monitors' EDID says, for the `monitors` extra. */
  monitors(): Promise<readonly DisplayMonitorInfo[]>;

  /** The display id of the foreground window's display; undefined with no foreground window. */
  activeDisplayId(): bigint | undefined;

  /** The display id of the display under the mouse pointer. */
  displayIdUnderCursor(): bigint | undefined;
}

/** Where `ScreenDetails` finds the displays the user works on and points at. */
export type ScreenLocator = Pick<ScreenBackend, "activeDisplayId" | "displayIdUnderCursor">;

/**
 * The bounds and work area of a display.
 *
 */
export interface ScreenGeometry {
  readonly scale: number;
  readonly areas: readonly DisplayAreaInfo[];
}

function pixels({ value, scale }: {
  value: number;
  scale: number;
}) {
  return Math.round(value / scale);
}

/**
 * The primary display of a list.
 *
 */
export function primaryOf(areas: readonly DisplayAreaInfo[]) {
  return areas.find(area => area.isPrimary) ?? areas[0];
}

/**
 * The orientation type of a display size.
 *
 */
export function orientationTypeOf(area: DisplayAreaInfo | undefined) {
  const isPortrait = area !== undefined && area.outerBounds.height > area.outerBounds.width;
  return isPortrait ? OrientationType.PORTRAIT_PRIMARY : OrientationType.LANDSCAPE_PRIMARY;
}

/** `screen.orientation`: portrait or landscape from the primary display's shape; it cannot be locked. */
export class ScreenOrientation extends HandlerEventTarget {
  private current: OrientationType;

  /** Made by `installScreen`. */
  constructor(type: OrientationType) {
    super();
    this.current = type;
  }

  get type() {
    return this.current;
  }

  get angle() {
    return 0;
  }

  /**
   * Locks the orientation.
   *
   * @returns Never; Windows desktop displays cannot be locked, so it rejects `NotSupportedError`.
   */
  async lock() {
    throw domException({
      name: DomErrorName.NOT_SUPPORTED,
      message: "Orientation lock is not supported on this display"
    });
  }

  unlock() {}

  get onchange() {
    return this.getHandler("change");
  }

  set onchange(handler: EventListener | null) {
    this.setHandler({
      type: "change",
      handler
    });
  }

  /**
   * Takes the shape of the display now and fires `change` when it flipped.
   *
   * @param type - The orientation now.
   */
  update(type: OrientationType) {
    const hasChanged = type !== this.current;
    this.current = type;

    if (hasChanged) {
      this.dispatchEvent(new Event("change"));
    }
  }

  get [Symbol.toStringTag]() {
    return "ScreenOrientation";
  }
}

/** One display: the members of `screen`, and the extra ones of the Window Management API. */
export class Screen extends HandlerEventTarget {
  readonly orientation: ScreenOrientation;
  private readonly geometry: () => ScreenGeometry;

  /** Made by `installScreen`. */
  constructor(geometry: () => ScreenGeometry, orientation: ScreenOrientation) {
    super();
    this.geometry = geometry;
    this.orientation = orientation;
  }

  private get area() {
    return primaryOf(this.geometry().areas);
  }

  get width() {
    return pixels({
      value: this.area?.outerBounds.width ?? 0,
      scale: this.geometry().scale
    });
  }

  get height() {
    return pixels({
      value: this.area?.outerBounds.height ?? 0,
      scale: this.geometry().scale
    });
  }

  get availWidth() {
    return pixels({
      value: this.area?.workArea.width ?? 0,
      scale: this.geometry().scale
    });
  }

  get availHeight() {
    return pixels({
      value: this.area?.workArea.height ?? 0,
      scale: this.geometry().scale
    });
  }

  get colorDepth() {
    return COLOR_DEPTH;
  }

  get pixelDepth() {
    return COLOR_DEPTH;
  }

  /** Whether the desktop spans more than one display. */
  get isExtended() {
    return this.geometry().areas.length > 1;
  }

  get onchange() {
    return this.getHandler("change");
  }

  set onchange(handler: EventListener | null) {
    this.setHandler({
      type: "change",
      handler
    });
  }

  get [Symbol.toStringTag]() {
    return "Screen";
  }
}

/** A display of `getScreenDetails().screens`. */
export class ScreenDetailed {
  readonly width: number;
  readonly height: number;
  readonly availWidth: number;
  readonly availHeight: number;
  readonly availLeft: number;
  readonly availTop: number;
  readonly left: number;
  readonly top: number;
  readonly colorDepth = COLOR_DEPTH;
  readonly pixelDepth = COLOR_DEPTH;
  readonly isPrimary: boolean;
  readonly isInternal = false;
  readonly devicePixelRatio: number;
  readonly label: string;

  /** The area's id in Windows (`DisplayId`). WinUI-only. */
  readonly displayId: string;

  /** Frames a second of the display's current mode. WinUI-only. */
  readonly refreshRate: number;

  /** Made by `getScreenDetails`. */
  constructor({ area, scale, index }: {
    area: DisplayAreaInfo;
    scale: number;
    index: number;
  }) {
    this.width = pixels({
      value: area.outerBounds.width,
      scale
    });
    this.height = pixels({
      value: area.outerBounds.height,
      scale
    });
    this.availWidth = pixels({
      value: area.workArea.width,
      scale
    });
    this.availHeight = pixels({
      value: area.workArea.height,
      scale
    });
    this.availLeft = pixels({
      value: area.workArea.x,
      scale
    });
    this.availTop = pixels({
      value: area.workArea.y,
      scale
    });
    this.left = pixels({
      value: area.outerBounds.x,
      scale
    });
    this.top = pixels({
      value: area.outerBounds.y,
      scale
    });
    this.isPrimary = area.isPrimary;
    this.devicePixelRatio = scale;
    this.label = `Display ${index + 1}`;
    this.displayId = area.id.toString();
    this.refreshRate = area.refreshRate;
  }

  get [Symbol.toStringTag]() {
    return "ScreenDetailed";
  }
}

/** What `getScreenDetails()` resolves to: every display, and events when they change. */
export class ScreenDetails extends HandlerEventTarget {
  private list: readonly ScreenDetailed[];

  /** What EDID says about each monitor (name, native resolution, physical size, brightness). WinUI-only. */
  readonly monitors: readonly DisplayMonitorInfo[];

  private readonly locator: ScreenLocator;

  /** Made by `getScreenDetails`. */
  constructor({ screens, monitors, locator }: {
    screens: readonly ScreenDetailed[];
    monitors: readonly DisplayMonitorInfo[];
    locator: ScreenLocator;
  }) {
    super();
    this.list = screens;
    this.monitors = monitors;
    this.locator = locator;
  }

  private screenOf(displayId: bigint | undefined) {
    const id = displayId?.toString();
    return this.list.find(screen => screen.displayId === id);
  }

  /** The display of the foreground window, the one the user works on, read when asked. WinUI-only. */
  get activeScreen() {
    return this.screenOf(this.locator.activeDisplayId());
  }

  /** The display under the mouse pointer, read when asked. WinUI-only. */
  get screenUnderCursor() {
    return this.screenOf(this.locator.displayIdUnderCursor());
  }

  get screens() {
    return this.list;
  }

  get currentScreen() {
    return this.list.find(screen => screen.isPrimary) ?? this.list[0];
  }

  get onscreenschange() {
    return this.getHandler("screenschange");
  }

  set onscreenschange(handler: EventListener | null) {
    this.setHandler({
      type: "screenschange",
      handler
    });
  }

  get oncurrentscreenchange() {
    return this.getHandler("currentscreenchange");
  }

  set oncurrentscreenchange(handler: EventListener | null) {
    this.setHandler({
      type: "currentscreenchange",
      handler
    });
  }

  /**
   * Takes the displays now; fires `screenschange` when the set or a geometry changed.
   *
   * @param screens - The displays now.
   */
  update(screens: readonly ScreenDetailed[]) {
    const before = JSON.stringify(this.list);
    const previousCurrent = this.currentScreen?.displayId;
    this.list = screens;

    const isSame = JSON.stringify(screens) === before;
    if (isSame) {
      return;
    }

    this.dispatchEvent(new Event("screenschange"));
    const hasMoved = this.currentScreen?.displayId !== previousCurrent;
    if (hasMoved) {
      this.dispatchEvent(new Event("currentscreenchange"));
    }
  }

  get [Symbol.toStringTag]() {
    return "ScreenDetails";
  }
}
