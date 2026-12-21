import { keepInBackground } from "#src/window/events/background.js";
import { adoptOrphan, leaveOrphan, reclaimOrphan, whenOrphansFree } from "./orphan-hold.ts";
import { SizeUnit as SizeUnitKind } from "#src/window/display/css-pixels.js";
import { foregroundWindowHandle, ownWindow, placeTopmost, placeUnder } from "#src/window/native.js";
import { createScaleTracker } from "#src/window/display/scale.js";
import { onTeardown } from "./teardown.ts";
import type { WindowEvent } from "#src/window/events/window-events.js";
import type { Window} from "#src/winui.js";
import { WindowActivationState } from "#src/winui.js";
import type { AttachOptions } from "#src/window/host/layers/props.js";
import { isGiven } from "#src/window/host/layers/sides.js";
import { WindowPlacing } from "#src/window/host/layers/placement.svelte.js";
import { holdPresence, presentPresence } from "#src/renderer/host/animation/presence.js";
import { CompositionTarget } from "#winui/microsoft/ui/xaml/media/CompositionTarget";

export type { AttachOptions, WindowPlacement, WindowProps } from "#src/window/host/layers/props.js";

export type { WindowBounds, WindowSize } from "#src/window/placement/anchor.js";

class WindowHost extends WindowPlacing {
  private readonly unsubscribe: (() => void)[] = [];

  private readonly listening = new AbortController();

  private stopPresenting: (() => void) | null = null;

  constructor(options: AttachOptions, orphan: Window | undefined) {
    super(options, orphan);
    const { content } = options;
    const { window } = this.handle;
    const isNewBackgroundWindow = this.isKeptInBackground && !this.isTakenOver;
    if (isNewBackgroundWindow) {
      keepInBackground(this.handle.appWindow.id.value);
    }

    this.handle.addEventListener("closing", event => {
      if (this.isCloseRefused(event)) {
        event.preventDefault();
      }
    }, { signal: this.listening.signal });
    holdPresence(content);
    window.content = content;
    this.keepInLine(() => this.syncContainer());
    this.keepInLine(() => this.syncText());
    this.keepInLine(() => this.syncBackdrop());
    this.keepInLine(() => this.syncTheme());
    this.keepInLine(() => this.syncTitleBar());
    this.keepInLine(() => this.syncTitleBarLook());
    this.keepInLine(() => this.syncRegions());
    this.keepInLine(() => this.syncPresentation());
    this.keepInLine(() => this.syncLimits());
    this.keepInLine(() => this.syncFrame());
    $effect(() => this.syncParked());
    this.keepInLine(() => this.syncShape());

    if (!this.isTakenOver) {
      this.placeFirst();
    }

    $effect(() => this.syncCover());
    $effect(() => this.syncSize());
    $effect(() => this.fitToContent());
    this.syncOwner();
    this.listen();
    this.watchScale();
    this.show();
    $effect(() => this.syncVisibility());
  }

  /**
   * Ends the host. `isClosedLater`: its component is going while the
   * application goes on (a hot update re-creates it). The window is not closed
   * but offered for one tick to the component that replaces it, which takes it
   * over (no relaunch), and closed if nobody does. Closing it during the
   * component's teardown is no option: WinUI aborts Window.Close (E_ABORT).
   */
  dispose(isClosedLater: boolean) {
    this.releaseBackdrop?.();
    this.releaseBackdrop = null;
    for (const unsubscribe of this.unsubscribe.splice(0)) {
      unsubscribe();
    }

    this.stopPresenting?.();
    presentPresence(this.content);
    this.keeper?.cancel();
    this.listening.abort();

    if (isClosedLater) {
      const { window } = this.handle;
      leaveOrphan(window);
      setTimeout(() => whenOrphansFree(() => this.closeIfOrphan(window)), 0);
      return;
    }

    this.handle.close();
  }

  private closeIfOrphan(window: Window) {
    const isOrphan = reclaimOrphan(window);
    if (isOrphan) {
      this.handle.close();
    }
  }

  // Applied now, so the window opens as it is meant to, and again whenever
  // what `sync` reads changes.
  private keepInLine(sync: () => void) {
    sync();
    $effect(sync);
  }

  // A window that is hidden stays so until the prop changes; the first show
  // (show()) already honors it.
  private syncVisibility() {
    const isHidden = this.props.isHidden === true;
    if (!this.hasShown) {
      return;
    }

    const { appWindow } = this.handle;
    if (isHidden) {
      appWindow.hide();
      this.stopPresenting?.();
      holdPresence(this.content);
      return;
    }

    const isHiddenNow = !appWindow.isVisible;
    if (isHiddenNow) {
      this.showWindow();
      this.reportCovered();
      return;
    }

    // Already on screen: a window taken over by a hot update whose new
    // component asked for it hidden at first and visible within the same
    // update. It never hid, so nothing would show it again, and what was held
    // for its first frame (the constructor's hold) would wait for good.
    this.presentAtNextFrame();
  }

  private syncOwner() {
    const { owner, isModal } = this.props;
    const hasOwner = owner !== undefined;
    if (hasOwner) {
      ownWindow({
        hwnd: this.handle.appWindow.id.value,
        owner: owner.appWindow.id.value
      });
    }

    const isModalWithoutOwner = isModal === true && !hasOwner;
    if (isModalWithoutOwner) {
      throw new Error("a modal window needs an owner");
    }

    if (isGiven(isModal)) {
      this.handle.presenter.isModal = isModal;
    }
  }

  // Asked on both ways a window closes (handle.close() does not raise
  // AppWindow.Closing); a window that is going is saved where it stands.
  private isCloseRefused(event: WindowEvent<"closing">) {
    const isRefused = this.props.onclosing?.(event) === true || event.defaultPrevented || event.args.cancel;
    if (!isRefused) {
      this.keeper?.saveNow();
    }

    return isRefused;
  }

  private listen() {
    const { handle } = this;
    const options = { signal: this.listening.signal };
    handle.addEventListener("activated", event => {
      this.props.onactivated?.(event);
      this.props.onactivechanged?.(event.args.windowActivationState !== WindowActivationState.Deactivated);
    }, options);
    handle.addEventListener("closed", event => {
      // A DesktopAcrylicController left attached crashes the process when the
      // window goes (access violation at exit).
      this.releaseBackdrop?.();
      this.releaseBackdrop = null;
      this.props.onclosed?.(event);
    }, options);
    handle.addEventListener("changed", event => {
      const { args } = event;
      const isMoved = args.didPositionChange || args.didSizeChange;
      if (isMoved) {
        this.reportBounds();
      }

      const isStateChange = isMoved || args.didPresenterChange;
      if (isStateChange) {
        this.keeper?.changed();
      }

      if (args.didSizeChange) {
        this.syncShape();
      }

      this.props.onchanged?.(event);
    }, options);
    handle.addEventListener("sizechanged", event => this.props.onsizechanged?.(event), options);
    handle.addEventListener("visibilitychanged", event => this.props.onvisibilitychanged?.(event), options);
    handle.addEventListener("destroying", event => this.props.ondestroying?.(event), options);
    this.unsubscribe.push(this.content.onLayoutUpdated(() => this.fitToContent()));
  }

  // XamlRoot, which reports the scale, exists once the content is loaded.
  private watchScale() {
    const tracker = createScaleTracker({
      readScale: () => this.handle.scale,
      onChange: scale => {
        const isPhysical = this.props.sizeUnit === SizeUnitKind.physical;
        if (isPhysical) {
          this.resizeToProps();
        }

        this.syncLimits();
        this.syncRegions();
        this.syncShape();
        this.fitToContent();
        this.props.onscalechanged?.(scale);
      }
    });
    this.unsubscribe.push(
      this.content.onceLoaded(() => {
        this.unsubscribe.push(this.content.xamlRoot.onChanged(() => tracker.check()));
      })
    );
  }

  private reportBounds() {
    const { position, size } = this.handle.appWindow;
    this.props.onboundschanged?.({
      x: position.x,
      y: position.y,
      width: size.width,
      height: size.height
    });
  }

  // Shown, and then the bounds it opened with are reported: an app that keeps
  // them (to reopen where the window was) needs them before the user moves it.
  private show() {
    const isHidden = this.props.isHidden === true;
    const isToShow = !isHidden && !this.isTakenOver;
    if (isToShow) {
      this.showWindow();
      this.keeper?.restoreState();
    }

    const isAlreadyOnScreen = !isHidden && this.isTakenOver;
    if (isAlreadyOnScreen) {
      this.presentAtNextFrame();
    }

    this.hasShown = true;
    this.reportCovered();
    this.syncShape();
    this.reportBounds();
  }

  // What started while the window was away starts with the first frame it
  // draws after it shows (CompositionTarget.Rendering), not with the show: the
  // show is a frame or more before anything is on screen. Rendering, not
  // Rendered: Rendered comes only once something in the tree has changed, which
  // a window whose content moves only on the composition thread can wait long for.
  private presentAtNextFrame() {
    this.stopPresenting?.();
    const token = CompositionTarget.add_Rendering(() => {
      this.stopPresenting?.();
      presentPresence(this.content);
    });
    this.stopPresenting = () => {
      CompositionTarget.remove_Rendering(token);
      this.stopPresenting = null;
    };
  }

  private showWindow() {
    const { window } = this.handle;
    const isBackground = this.props.activate === false || this.isKeptInBackground;
    if (isBackground) {
      window.appWindow.showWithActivation(false);
      this.stayUnderForeground();
    } else {
      window.activate();
    }

    this.keepOnTop();
    this.presentAtNextFrame();
  }

  // Shown without activation, a window still goes to the top of the z-order
  // when its process may take the foreground (one started from the window in
  // front, as a dev server's is): it is put back under the window in front.
  private stayUnderForeground() {
    const hwnd = this.handle.appWindow.id.value;
    const foreground = foregroundWindowHandle();
    const isOtherInFront = foreground !== 0n && foreground !== hwnd;
    if (isOtherInFront) {
      placeUnder({
        hwnd,
        above: foreground
      });
    }
  }

  // WinUI's IsAlwaysOnTop, set while the window was hidden, leaves it out of
  // the topmost band; showing it brings it in.
  private keepOnTop() {
    const isToRaise = this.props.isAlwaysOnTop === true && this.isWindowed;
    if (isToRaise) {
      placeTopmost(this.handle.appWindow.id.value);
    }
  }
}

/**
 * Opens the window around `content`; `titleBar` is read whenever it is needed
 * (it is state in the component, the element of its titleBar snippet). Call it
 * where an effect can be created (a component, or an effect root).
 */
export function attachWindow(options: AttachOptions) {
  const host = new WindowHost(options, adoptOrphan());
  const forget = onTeardown(() => host.dispose(false));
  host.handle.window.onClosed(forget);
  return {
    handle: host.handle,
    dispose() {
      forget();
      host.dispose(true);
    }
  };
}

/**
 * `attachWindow` for code that is not a component (`createWindow`): the
 * window's effects live in a root of their own, which ends with the window.
 */
export function attachStandaloneWindow(options: AttachOptions) {
  // State, so assigning one changes the open window, as a component's props do.
  const props = $state({ ...options.props });
  const attached: ReturnType<typeof attachWindow>[] = [];
  const stop = $effect.root(() => {
    attached.push(
      attachWindow({
      ...options,
      props
    })
    );
  });
  const [opened] = attached;
  const isOpen = opened !== undefined;
  if (!isOpen) {
    stop();
    throw new Error("the window did not open");
  }

  opened.handle.window.onClosed(stop);
  return {
    ...opened,
    props
  };
}
