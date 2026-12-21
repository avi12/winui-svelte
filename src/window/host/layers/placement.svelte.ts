import type { WindowBounds, WindowSize } from "#src/window/placement/anchor.js";
import { fittedBounds, SizeToContent as SizeToContentKind, WindowAnchor as WindowAnchorKind } from "#src/window/placement/anchor.js";
import { heldFrame } from "#src/window/placement/held-frame.js";
import { backgroundPlacement } from "#src/window/events/background.js";
import { coverWindow } from "#src/window/placement/cover.js";
import { SizeUnit as SizeUnitKind, toDevicePixels, toWindowPixels } from "#src/window/display/css-pixels.js";
import { DisplayArea, DisplayAreaFallback } from "#src/winui.js";
import type { WindowPlacement } from "#src/window/host/layers/props.js";
import { isGiven, limitOf, sideOf } from "#src/window/host/layers/sides.js";
import { WindowFrame } from "#src/window/host/layers/frame.svelte.js";

/** Where the window sits and how large it is. */
export class WindowPlacing extends WindowFrame {
  private appliedCoverKey: string | null = null;

  private coveredBounds: WindowBounds | null = null;

  private isFitting = false;

  // The size and place it opens at: where it was (a dev swap puts the new
  // window where the old one was), else centered.
  protected placeFirst() {
    const { props } = this;
    const { appWindow } = this.handle.window;
    const { scale } = this.handle;
    const isCoverGiven = props.cover !== undefined && !this.isKeptInBackground;
    if (isCoverGiven) {
      this.applyCover();
      return;
    }

    const isRestored = this.keeper?.restore({ isPresentationFree: props.presentation === undefined }) === true;
    if (isRestored) {
      return;
    }

    const current = this.openSize ?? appWindow.size;
    const size = this.sizeAt({
      current,
      scale
    });
    if (this.isKeptInBackground) {
      appWindow.moveAndResize(
        backgroundPlacement({
          width: props.placement?.width ?? size.width,
          height: props.placement?.height ?? size.height
        })
      );
      return;
    }

    const placement = props.placement ?? null;
    const isPlaced = placement !== null;
    if (isPlaced) {
      this.placeAt({
        placement,
        size,
        scale
      });
      return;
    }

    this.sizeAndCenter({
      current,
      size,
      scale
    });
  }

  // The key of what `cover` asks for, so that a new object with the same
  // display and region is not placed again.
  private coverKey() {
    const { cover } = this.props;
    if (!isGiven(cover)) {
      return null;
    }

    const { display, region } = cover;
    const { x, y, width, height } = region ?? {};
    return [String(display), x, y, width, height].join(",");
  }

  private applyCover() {
    const { cover } = this.props;
    if (!isGiven(cover)) {
      return;
    }

    this.coveredBounds = coverWindow({
      appWindow: this.handle.appWindow,
      ...cover
    });
    this.appliedCoverKey = this.coverKey();
  }

  protected syncCover() {
    const key = this.coverKey();
    const isToCover = key !== null && key !== this.appliedCoverKey && !this.isKeptInBackground;
    if (!isToCover) {
      return;
    }

    this.applyCover();
    this.reportCovered();
  }

  protected reportCovered() {
    const { coveredBounds } = this;
    const isReady = coveredBounds !== null && this.hasShown && this.handle.appWindow.isVisible;
    if (!isReady) {
      return;
    }

    this.coveredBounds = null;
    this.props.oncovered?.(coveredBounds);
  }

  private placeAt({ placement, size, scale }: {
    placement: WindowPlacement;
    size: WindowSize;
    scale: number;
  }) {
    const { appWindow } = this.handle.window;
    const target = {
      x: placement.x,
      y: placement.y,
      width: placement.width ?? size.width,
      height: placement.height ?? size.height
    };
    appWindow.moveAndResize(target);
    // Moved to a display with another scale, the window was resized by that
    // scale's ratio on the way (WM_DPICHANGED): placed again at the scale it
    // has now, so that it is never shown at the wrong size.
    const isRescaled = this.handle.scale !== scale;
    if (isRescaled) {
      appWindow.moveAndResize(target);
    }
  }

  private sizeAndCenter({ current, size, scale }: {
    current: WindowSize;
    size: WindowSize;
    scale: number;
  }) {
    const { appWindow } = this.handle.window;
    appWindow.resize(size);
    const isCentered = this.props.isCentered ?? true;
    if (isCentered) {
      this.center();
    }

    // Centered on a display with another scale, the window was resized by that
    // scale's ratio on the way (WM_DPICHANGED): sized again at the scale of
    // the display it landed on, so a physical size is exact there.
    const isRescaled = this.handle.scale !== scale;
    if (isRescaled) {
      appWindow.resize(
        this.sizeAt({
          current,
          scale: this.handle.scale
        })
      );

      if (isCentered) {
        this.center();
      }
    }
  }

  // The width and height props in device pixels at `scale`; a side the props
  // leave out is `current`'s.
  private sizeAt({ current, scale }: {
    current: WindowSize;
    scale: number;
  }) {
    const { width, height, sizeUnit } = this.props;
    const unit = sizeUnit ?? SizeUnitKind.dip;
    return {
      width: width === undefined ? current.width : toWindowPixels({
        value: width,
        unit,
        scale
      }),
      height: height === undefined ? current.height : toWindowPixels({
        value: height,
        unit,
        scale
      })
    };
  }

  private center() {
    const { appWindow } = this.handle.window;
    const display = DisplayArea.getFromWindowId(appWindow.id, DisplayAreaFallback.Nearest);
    const area = display.workArea;
    appWindow.move({
      x: area.x + Math.round((area.width - appWindow.size.width) / 2),
      y: area.y + Math.round((area.height - appWindow.size.height) / 2)
    });
  }

  // A new width or height resizes the window; the user's own resizing is not
  // undone, since the props did not change. A side that follows the content
  // (sizeToContent) is the content's to set.
  protected syncSize() {
    const { width, height, sizeUnit } = this.props;
    const unit = sizeUnit ?? SizeUnitKind.dip;
    const isChanged = width !== this.appliedSize.width ||
      height !== this.appliedSize.height ||
      unit !== this.appliedSize.unit;
    if (!isChanged) {
      return;
    }

    this.appliedSize = {
      width,
      height,
      unit
    };
    this.resizeToProps();
  }

  protected resizeToProps() {
    const { width, height, sizeUnit } = this.props;
    const unit = sizeUnit ?? SizeUnitKind.dip;
    const { appWindow } = this.handle.window;
    const { scale } = this.handle;
    const { isWidthFitted, isHeightFitted } = this.fittedSides;
    appWindow.resize({
      width: sideOf({
        value: width,
        current: appWindow.size.width,
        isFitted: isWidthFitted,
        unit,
        scale
      }),
      height: sideOf({
        value: height,
        current: appWindow.size.height,
        isFitted: isHeightFitted,
        unit,
        scale
      })
    });
  }

  // Sizes the window to what its content asks for, whenever the prop, the
  // limits, the scale or a layout pass changes it: one MoveAndResize, so the
  // anchor corner never moves between the size and the position.
  protected fitToContent() {
    const mode = this.props.sizeToContent ?? SizeToContentKind.none;
    const anchor = this.props.anchor ?? WindowAnchorKind.topLeft;
    const { minWidth, minHeight, maxWidth, maxHeight } = this.props;
    const isFitted = mode !== SizeToContentKind.none && this.isWindowed;
    // A borderless window that would move as it resizes holds its frame instead
    const isHeld = isFitted && this.props.isBorderless === true && anchor !== WindowAnchorKind.topLeft;
    const isReleased = !isHeld && this.heldClip != null;
    if (isReleased) {
      this.heldClip = null;
      this.syncShape();
    }

    const isIdle = !isFitted || this.isFitting;
    if (isIdle) {
      return;
    }

    const { desiredSize } = this.content;
    const isMeasured = desiredSize.width > 0 && desiredSize.height > 0;
    if (!isMeasured) {
      return;
    }

    const { appWindow, scale } = this.handle;
    const { size, position, clientSize } = appWindow;
    const frame = {
      width: size.width - clientSize.width,
      height: size.height - clientSize.height
    };
    const bounds = {
      ...position,
      ...size
    };
    const desired = {
      width: toDevicePixels({
        value: desiredSize.width,
        scale
      }) + frame.width,
      height: toDevicePixels({
        value: desiredSize.height,
        scale
      }) + frame.height
    };
    const limits = {
      minWidth: limitOf({
        value: minWidth,
        fallback: 0,
        scale
      }),
      minHeight: limitOf({
        value: minHeight,
        fallback: 0,
        scale
      }),
      maxWidth: limitOf({
        value: maxWidth,
        fallback: Infinity,
        scale
      }),
      maxHeight: limitOf({
        value: maxHeight,
        fallback: Infinity,
        scale
      })
    };
    if (isHeld) {
      const held = heldFrame({
        bounds,
        desired,
        mode,
        anchor,
        limits,
        isFirst: this.heldClip == null
      });
      this.moveAndResizeOnce(held.bounds);
      this.heldClip = held.clip;
      this.syncShape();
      return;
    }

    this.moveAndResizeOnce(
      fittedBounds({
        bounds,
        desired,
        mode,
        anchor,
        limits
      })
    );
  }

  // One MoveAndResize, which does not fit the content again while it runs
  private moveAndResizeOnce(target: WindowBounds | null) {
    const { appWindow } = this.handle;
    const hasTarget = target !== null;
    if (!hasTarget) {
      return;
    }

    this.isFitting = true;
    try {
      appWindow.moveAndResize(target);
    } finally {
      this.isFitting = false;
    }
  }
}
