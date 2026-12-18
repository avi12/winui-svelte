import { windowStateFile, WindowStateKeeper } from "#src/window/placement/window-state-keeper.js";
import type { SizeUnit } from "#src/window/display/css-pixels.js";
import type { WindowSize } from "#src/window/placement/anchor.js";
import { Window } from "#src/winui.js";
import { SizeUnit as SizeUnitKind } from "#src/window/display/css-pixels.js";
import { joinAppUserModel } from "#src/window/native.js";
import { anchorSidesOf, SizeToContent as SizeToContentKind, WindowAnchor as WindowAnchorKind } from "#src/window/placement/anchor.js";
import { applyCaptionButtonColors, applyIconShowOptions, applyRegions, applyTheme, applyTitleBarHeight } from "#src/window/appearance/apply-chrome.js";
import type { Backdrop } from "#src/window/appearance/backdrop.js";
import { applyBackdrop, Backdrop as BackdropKind } from "#src/window/appearance/backdrop.js";
import { isBackgroundRun } from "#src/window/events/background-mode.js";
import type { CaptionButtonProperty, IconShowOptions, TitleBarHeight, WindowRegion } from "#src/window/appearance/chrome.js";
import { IconShowOptions as IconShowOptionsKind, TitleBarHeight as TitleBarHeightKind, WindowPresentation, WindowTheme } from "#src/window/appearance/chrome.js";
import { WindowHandle } from "#src/window/host/window-handle.js";
import type { FrameworkElement } from "#src/winui.js";
import { Grid, HorizontalAlignment, NonClientRegionKind, ScrollBarVisibility, ScrollMode, ScrollViewer, VerticalAlignment } from "#src/winui.js";
import type { AttachOptions, WindowProps } from "#src/window/host/layers/props.js";
import { isGiven } from "#src/window/host/layers/sides.js";

/** The window's title, backdrop, theme and title bar. */
export class WindowChrome {
  readonly handle: WindowHandle;

  protected readonly props: WindowProps;

  protected readonly titleBar: () => FrameworkElement | null;

  protected readonly content: FrameworkElement;

  protected appliedBackdrop: Backdrop | null = null;

  protected releaseBackdrop: (() => void) | null = null;

  private isThemeApplied = false;

  private appliedHeight: TitleBarHeight | null = null;

  private appliedIconOptions: IconShowOptions | null = null;

  private appliedCaptionButtons: ReadonlySet<CaptionButtonProperty> = new Set();

  private readonly appliedRegions = new Set<NonClientRegionKind>();

  private scroller: ScrollViewer | null = null;
  protected readonly keeper: WindowStateKeeper | null;

  protected appliedSize: {
    width: number | undefined;
    height: number | undefined;
    unit: SizeUnit;
  };

  protected readonly openSize: WindowSize | undefined;

  protected readonly isTakenOver: boolean;

  constructor({ content, props, titleBar, size }: AttachOptions, orphan: Window | undefined) {
    this.props = props;
    this.openSize = size;
    this.content = content;
    this.titleBar = titleBar;
    this.appliedSize = {
      width: props.width,
      height: props.height,
      unit: props.sizeUnit ?? SizeUnitKind.dip
    };

    const { appUserModelId } = props;
    if (isGiven(appUserModelId)) {
      joinAppUserModel(appUserModelId);
    }

    const window = orphan ?? new Window();
    this.isTakenOver = orphan !== undefined;
    this.handle = new WindowHandle(window);
    const { stateKey } = props;
    this.keeper = isGiven(stateKey) ? new WindowStateKeeper({
      handle: this.handle,
      file: windowStateFile(stateKey)
    }) : null;
  }

  // A measure offers an element the space it has and clamps what it asks for
  // to that, so a root as large as the window could never ask for more or
  // less than the window is. Inside a ScrollViewer that may scroll along a
  // side the content sets, the root is offered all the room there (the
  // scroll bars stay hidden), and what it asks for is what it needs.
  protected syncContainer() {
    const { isWidthFitted, isHeightFitted } = this.fittedSides;
    const isAnySideFitted = isWidthFitted || isHeightFitted;
    const isFitted = isAnySideFitted && this.isWindowed;
    const { window } = this.handle;
    if (!isFitted) {
      this.uncontain();
      return;
    }

    const scroller = this.scroller ?? new ScrollViewer();
    scroller.horizontalScrollBarVisibility = isWidthFitted ? ScrollBarVisibility.Hidden : ScrollBarVisibility.Disabled;
    scroller.horizontalScrollMode = isWidthFitted ? ScrollMode.Enabled : ScrollMode.Disabled;
    scroller.verticalScrollBarVisibility = isHeightFitted ? ScrollBarVisibility.Hidden : ScrollBarVisibility.Disabled;
    scroller.verticalScrollMode = isHeightFitted ? ScrollMode.Enabled : ScrollMode.Disabled;
    this.alignToAnchor(scroller);
    const isContained = this.scroller !== null;
    if (isContained) {
      return;
    }

    window.content = new Grid();
    scroller.content = this.content;
    window.content = scroller;
    this.scroller = scroller;
  }

  // Content that has grown or shrunk is laid out a frame or more before the
  // window follows it, and it is laid out from the anchored corner, as the
  // window then grows or shrinks: from the top it would spill past the bottom
  // of a bottom-anchored window, which shakes the bottom of it. The anchor
  // ratio keeps a scroller whose content outgrew it scrolled to that edge.
  private alignToAnchor(scroller: ScrollViewer) {
    const { isRight, isBottom } = anchorSidesOf(this.props.anchor ?? WindowAnchorKind.topLeft);
    const { isWidthFitted, isHeightFitted } = this.fittedSides;
    const isRightAligned = isRight && isWidthFitted;
    const isBottomAligned = isBottom && isHeightFitted;
    this.content.horizontalAlignment = isRightAligned ? HorizontalAlignment.Right : HorizontalAlignment.Stretch;
    this.content.verticalAlignment = isBottomAligned ? VerticalAlignment.Bottom : VerticalAlignment.Stretch;
    scroller.horizontalAnchorRatio = isRightAligned ? 1 : 0;
    scroller.verticalAnchorRatio = isBottomAligned ? 1 : 0;
  }

  private uncontain() {
    const { scroller } = this;
    const isContained = scroller !== null;
    if (!isContained) {
      return;
    }

    const { window } = this.handle;
    window.content = new Grid();
    scroller.content = null;
    this.content.horizontalAlignment = HorizontalAlignment.Stretch;
    this.content.verticalAlignment = VerticalAlignment.Stretch;
    window.content = this.content;
    this.scroller = null;
  }

  protected syncText() {
    const { window } = this.handle;
    window.title = this.props.title ?? "";
    const { icon } = this.props;
    if (isGiven(icon)) {
      window.appWindow.setIcon(icon);
    }
  }

  protected syncBackdrop() {
    const backdrop = this.props.backdrop ?? BackdropKind.none;
    const isApplied = backdrop === this.appliedBackdrop;
    if (!isApplied) {
      this.releaseBackdrop?.();
      this.releaseBackdrop = applyBackdrop({
        window: this.handle.window,
        content: this.content,
        backdrop
      });
      this.appliedBackdrop = backdrop;
    }
  }

  protected syncTitleBar() {
    const bar = this.titleBar();
    const { window } = this.handle;
    const isExtended = this.props.extendsIntoTitleBar ?? bar !== null;
    window.extendsContentIntoTitleBar = isExtended;
    const isBarSet = isExtended && bar !== null;
    if (isBarSet) {
      window.setTitleBar(bar);
    }
  }

  // A window with no theme prop keeps the system's, and is only written to
  // once an app has set one.
  protected syncTheme() {
    const { theme } = this.props;
    const isGiven = theme !== undefined;
    const isUntouched = !isGiven && !this.isThemeApplied;
    if (isUntouched) {
      return;
    }

    this.isThemeApplied = true;
    applyTheme({
      appWindow: this.handle.appWindow,
      content: this.content,
      theme: theme ?? WindowTheme.system
    });
  }

  protected syncTitleBarLook() {
    const { appWindow } = this.handle;
    const { titleBarHeight, captionButtons } = this.props;
    const isHeightSet = titleBarHeight !== undefined || this.appliedHeight !== null;
    if (isHeightSet) {
      applyTitleBarHeight({
        appWindow,
        height: titleBarHeight ?? TitleBarHeightKind.standard
      });
      this.appliedHeight = titleBarHeight ?? null;
    }

    const { iconShowOptions } = this.props;
    const isIconSet = iconShowOptions !== undefined || this.appliedIconOptions !== null;
    if (isIconSet) {
      applyIconShowOptions({
        appWindow,
        options: iconShowOptions ?? IconShowOptionsKind.showIconAndSystemMenu
      });
      this.appliedIconOptions = iconShowOptions ?? null;
    }

    this.appliedCaptionButtons = applyCaptionButtonColors({
      appWindow,
      colors: captionButtons,
      applied: this.appliedCaptionButtons
    });
  }

  protected syncRegions() {
    const { dragRegions, passthroughRegions } = this.props;
    this.syncRegion({
      kind: NonClientRegionKind.Caption,
      regions: dragRegions
    });
    this.syncRegion({
      kind: NonClientRegionKind.Passthrough,
      regions: passthroughRegions
    });
  }

  private syncRegion({ kind, regions }: {
    kind: NonClientRegionKind;
    regions: readonly WindowRegion[] | undefined;
  }) {
    const isGiven = regions !== undefined;
    const isApplied = this.appliedRegions.has(kind);
    const isUntouched = !isGiven && !isApplied;
    if (isUntouched) {
      return;
    }

    applyRegions({
      appWindow: this.handle.appWindow,
      kind,
      regions: regions ?? [],
      scale: this.handle.scale
    });

    if (isGiven) {
      this.appliedRegions.add(kind);
    } else {
      this.appliedRegions.delete(kind);
    }
  }

  protected get isKeptInBackground() {
    return isBackgroundRun() || this.props.isParked === true;
  }

  protected get isWindowed() {
    const presentation = this.props.presentation ?? WindowPresentation.windowed;
    return presentation === WindowPresentation.windowed;
  }

  protected get fittedSides() {
    const mode = this.props.sizeToContent ?? SizeToContentKind.none;
    return {
      isWidthFitted: mode === SizeToContentKind.width || mode === SizeToContentKind.both,
      isHeightFitted: mode === SizeToContentKind.height || mode === SizeToContentKind.both
    };
  }
}
