import { applyPresentation, applyShownInSwitchers } from "#src/window/appearance/apply-chrome.js";
import { applyFrameStyle } from "#src/window/appearance/apply-frame.js";
import { Backdrop as BackdropKind } from "#src/window/appearance/backdrop.js";
import { isBackgroundRun } from "#src/window/events/background-mode.js";
import { backgroundPlacement } from "#src/window/events/background.js";
import { scaledRegion, WindowPresentation } from "#src/window/appearance/chrome.js";
import { toDevicePixels } from "#src/window/display/css-pixels.js";
import { changeStyles, clearWindowClip, excludeFromCapture, ExtendedStyle, WindowStyle } from "#src/window/native.js";
import { applyTransparentFrame } from "#src/window/appearance/transparent-backdrop.js";
import { isGiven } from "#src/window/host/layers/sides.js";
import { WindowChrome } from "#src/window/host/layers/chrome.svelte.js";
import type { WindowBounds } from "#src/window/placement/anchor.js";
import { shownPart } from "#src/window/placement/held-frame.js";
import { SettledClip } from "#src/window/appearance/settled-clip.js";

/** The window's presenter, limits, frame, border and shape. */
export class WindowFrame extends WindowChrome {
  // The content's rectangle in a held frame (held-frame.ts): the window is
  // clipped to it instead of to its whole size.
  protected heldClip: WindowBounds | null = null;

  private isPresentationApplied = false;

  private readonly appliedStyles = new Set<bigint>();

  private isBorderApplied = false;

  private isCaptureApplied = false;

  private isSwitcherApplied = false;

  private unparkedBounds: {
    x: number;
    y: number;
    width: number;
    height: number;
  } | null = null;

  private isClipApplied = false;

  private settledClip: SettledClip | undefined = new SettledClip();

  private isTopApplied = false;

  protected hasShown = false;

  // A window with no presentation prop keeps the one it has.
  protected syncPresentation() {
    const { presentation } = this.props;
    const isGiven = presentation !== undefined;
    const isUntouched = !isGiven && !this.isPresentationApplied;
    if (isUntouched) {
      return;
    }

    this.isPresentationApplied = isGiven;
    applyPresentation({
      appWindow: this.handle.appWindow,
      presentation: presentation ?? WindowPresentation.windowed
    });

    if (this.isKeptInBackground) {
      // A presenter (full screen, compact overlay) puts the window on a display.
      this.handle.appWindow.moveAndResize(backgroundPlacement(this.handle.appWindow.size));
    }
  }

  protected syncLimits() {
    if (!this.isWindowed) {
      return;
    }

    const { isAlwaysOnTop, isResizable, isMaximizable, isMinimizable } = this.props;
    const { minWidth, minHeight, maxWidth, maxHeight } = this.props;
    const { presenter, scale } = this.handle;
    const isTopChanged = isGiven(isAlwaysOnTop) || this.isTopApplied;
    if (isTopChanged) {
      presenter.isAlwaysOnTop = isAlwaysOnTop ?? false;
      this.isTopApplied = isGiven(isAlwaysOnTop);
    }

    if (isGiven(isResizable)) {
      presenter.isResizable = isResizable;
    }

    if (isGiven(isMaximizable)) {
      presenter.isMaximizable = isMaximizable;
    }

    if (isGiven(isMinimizable)) {
      presenter.isMinimizable = isMinimizable;
    }

    if (isGiven(minWidth)) {
      presenter.preferredMinimumWidth = toDevicePixels({
        value: minWidth,
        scale
      });
    }

    if (isGiven(minHeight)) {
      presenter.preferredMinimumHeight = toDevicePixels({
        value: minHeight,
        scale
      });
    }

    if (isGiven(maxWidth)) {
      presenter.preferredMaximumWidth = toDevicePixels({
        value: maxWidth,
        scale
      });
    }

    if (isGiven(maxHeight)) {
      presenter.preferredMaximumHeight = toDevicePixels({
        value: maxHeight,
        scale
      });
    }
  }

  // Parking after the window is open moves it off every display; dropping the
  // prop moves it back. The first placement is placeFirst's.
  protected syncParked() {
    const isParked = this.props.isParked === true && !isBackgroundRun();
    const { appWindow } = this.handle;
    if (!this.hasShown) {
      return;
    }

    const isToPark = isParked && this.unparkedBounds === null;
    if (isToPark) {
      const { x, y } = appWindow.position;
      const { width, height } = appWindow.size;
      this.unparkedBounds = {
        x,
        y,
        width,
        height
      };
      appWindow.moveAndResize(backgroundPlacement(appWindow.size));
      return;
    }

    const { unparkedBounds } = this;
    const isToUnpark = !isParked && unparkedBounds !== null;
    if (isToUnpark) {
      appWindow.moveAndResize(unparkedBounds);
      this.unparkedBounds = null;
    }
  }

  // The window styles, the borderless presenter and the capture affinity: all
  // left alone until the app names them.
  protected syncFrame() {
    const hwnd = this.handle.appWindow.id.value;
    const { isActivatable, isToolWindow, isClickThrough, isExcludedFromCapture, isShownInSwitchers } = this.props;
    const hasActivatable = isGiven(isActivatable);
    const frameStyles = [
      {
        style: {
          styles: ExtendedStyle.noActivate,
          isKeptInBackground: true
        },
        isOn: hasActivatable ? !isActivatable : undefined
      },
      {
        style: {
          styles: ExtendedStyle.toolWindow,
          isKeptInBackground: true
        },
        isOn: isToolWindow
      },
      {
        style: {
          styles: ExtendedStyle.transparent,
          isLayered: true
        },
        isOn: isClickThrough
      }
    ];
    for (const { style, isOn } of frameStyles) {
      applyFrameStyle({
        hwnd,
        style,
        isOn,
        isParked: this.isKeptInBackground,
        applied: this.appliedStyles
      });
    }

    const isCaptureGiven = isGiven(isExcludedFromCapture);
    const isCaptureChanged = isCaptureGiven || this.isCaptureApplied;
    if (isCaptureChanged) {
      excludeFromCapture({
        hwnd,
        isExcluded: isExcludedFromCapture === true
      });
      this.isCaptureApplied = isCaptureGiven;
    }

    const isSwitcherGiven = isGiven(isShownInSwitchers);
    const isSwitcherChanged = isSwitcherGiven || this.isSwitcherApplied;
    if (isSwitcherChanged) {
      applyShownInSwitchers({
        appWindow: this.handle.appWindow,
        isShown: isShownInSwitchers ?? true
      });
      this.isSwitcherApplied = isSwitcherGiven;
    }

    this.syncBorder();
  }

  private syncBorder() {
    const { isBorderless } = this.props;
    const isGivenNow = isGiven(isBorderless);
    const isChanged = this.isWindowed && (isGivenNow || this.isBorderApplied);
    if (!isChanged) {
      return;
    }

    const hasFrame = isBorderless !== true;
    this.handle.presenter.setBorderAndTitleBar(hasFrame, hasFrame);

    if (!hasFrame) {
      // The presenter leaves the dialog frame: a white 3 pixel edge inside the
      // window that the content does not cover, and a client area smaller
      // than the window.
      changeStyles({
        hwnd: this.handle.appWindow.id.value,
        styles: WindowStyle.dialogFrame,
        isOn: false
      });
    }

    this.isBorderApplied = isGivenNow;
    const isTransparent = this.appliedBackdrop === BackdropKind.transparent;
    if (isTransparent) {
      applyTransparentFrame(this.handle.appWindow.id.value);
    }
  }

  // Clipped to its rounded rectangle; again whenever the size or the scale
  // changes, since the clip is in pixels. The content's rectangle is the held
  // clip, else the whole window, and `shownRegion` narrows it.
  protected syncShape() {
    const { cornerRadius, shownRegion } = this.props;
    const isRounded = isGiven(cornerRadius);
    const isShownPart = shownRegion !== undefined;
    // undefined in a window a hot swap gave this code, which never set it
    const { heldClip } = this;
    const isHeld = heldClip != null;
    const isChanged = isRounded || isShownPart || isHeld || this.isClipApplied;
    if (!isChanged) {
      return;
    }

    const hwnd = this.handle.appWindow.id.value;
    // A transparent window whose region is taken away (SetWindowRgn with none)
    // draws nothing until it is given one again, so it keeps one of its whole
    // size instead, sized again with the window.
    const isTransparent = this.appliedBackdrop === BackdropKind.transparent;
    this.isClipApplied = isRounded || isTransparent || isShownPart || isHeld;

    // undefined in a window a hot swap gave this code
    this.settledClip ??= new SettledClip();

    if (!this.isClipApplied) {
      this.settledClip.reset();
      clearWindowClip(hwnd);
      return;
    }

    const { scale } = this.handle;
    const content = heldClip ?? {
      x: 0,
      y: 0,
      ...this.handle.appWindow.size
    };
    const clip = isShownPart ? shownPart({
      content,
      shown: scaledRegion({
        region: shownRegion,
        scale
      })
    }) : content;
    this.settledClip.apply({
      hwnd,
      clip,
      radius: isRounded ? toDevicePixels({
        value: cornerRadius,
        scale
      }) : 0
    });
  }
}
