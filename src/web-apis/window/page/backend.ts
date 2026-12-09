import { launchUri } from "#src/data-transfer/services/launcher.js";
import { DisplayStatus } from "#src/devices/bindings.js";
import { listenIfAllowed } from "#src/devices/live/subscription.js";
import { type SystemPowerSource, windowsSystemPowerSource } from "#src/devices/power/system-power.js";
import { flush } from "#src/runtime/scheduling.js";
import { type PageBackend, type PageListener, type PageWindow, WindowState } from "#src/web-apis/window/page/types.js";
import { AppWindowPresenterKind, OverlappedPresenter, projectAs, WindowActivationState } from "#src/winui.js";

// Microsoft.UI.Windowing.OverlappedPresenterState: Maximized 0, Minimized 1, Restored 2.
const OVERLAPPED_MAXIMIZED = 0;

const OVERLAPPED_MINIMIZED = 1;

function stateOf(handle: PageWindow) {
  const { presenter } = handle.appWindow;
  const isOverlapped = presenter.kind === AppWindowPresenterKind.Overlapped;
  if (!isOverlapped) {
    return presenter.kind === AppWindowPresenterKind.FullScreen ? WindowState.FULLSCREEN : WindowState.COMPACT_OVERLAY;
  }

  const overlapped = projectAs(presenter, OverlappedPresenter);
  const isMinimized = overlapped.state === OVERLAPPED_MINIMIZED;
  if (isMinimized) {
    return WindowState.MINIMIZED;
  }

  const isMaximized = overlapped.state === OVERLAPPED_MAXIMIZED;
  return isMaximized ? WindowState.MAXIMIZED : WindowState.NORMAL;
}

const PRESENTER_KINDS = new Map<WindowState, AppWindowPresenterKind>([
  [WindowState.FULLSCREEN, AppWindowPresenterKind.FullScreen],
  [WindowState.COMPACT_OVERLAY, AppWindowPresenterKind.CompactOverlay]
]);

/** The page API over a real window: the Window, its AppWindow and presenters. */
export class WindowPageBackend implements PageBackend {
  private handle: PageWindow | null = null;
  private isFocused = false;
  private isClosed = false;
  private readonly listeners = new Set<PageListener>();
  private stops: (() => void)[] = [];
  private readonly power: SystemPowerSource;

  constructor(power: SystemPowerSource = windowsSystemPowerSource()) {
    this.power = power;
  }

  /** Follows this window from now on; returns what stops following it. */
  attach(handle: PageWindow) {
    this.detach();
    this.handle = handle;
    this.isClosed = false;
    const { window, appWindow } = handle;
    this.stops = [
      window.onActivated((_sender, args) => {
        this.isFocused = args.windowActivationState !== WindowActivationState.Deactivated;
        this.notifyChanged();
      }),
      window.onVisibilityChanged(() => this.notifyChanged()),
      appWindow.onChanged(() => this.notifyChanged()),
      appWindow.onClosing((_sender, args) => {
        const isKeptOpen = [...this.listeners].some(listener => listener.closing());
        if (isKeptOpen) {
          args.cancel = true;
        }
      }),
      window.onClosed(() => {
        this.isClosed = true;
        for (const listener of this.listeners) {
          listener.closed();
        }
      }),
      ...this.power.subscriptions.map(subscription => listenIfAllowed({
        subscription,
        notify: () => this.notifyChanged()
      }))
    ];
    this.notifyChanged();
    return () => this.detach();
  }

  read() {
    const { handle } = this;
    const isOpen = handle !== null && !this.isClosed;
    if (!isOpen) {
      return {
        isVisible: false,
        isDisplayOn: true,
        resumeCount: 0,
        isFocused: false,
        state: WindowState.NORMAL,
        title: "",
        isClosed: this.isClosed
      };
    }

    const state = stateOf(handle);
    const { displayStatus, resumeCount } = this.readPower();
    return {
      isVisible: handle.appWindow.isVisible && state !== WindowState.MINIMIZED,
      isDisplayOn: displayStatus !== DisplayStatus.Off,
      resumeCount,
      isFocused: this.isFocused,
      state,
      title: handle.appWindow.title,
      isClosed: false
    };
  }

  subscribe(listener: PageListener) {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  setState(state: WindowState) {
    const { handle } = this;
    const isDetached = handle === null;
    if (isDetached) {
      return;
    }

    const kind = PRESENTER_KINDS.get(state);
    const isPresenterState = kind !== undefined;
    if (isPresenterState) {
      handle.appWindow.setPresenterByKind(kind);
      return;
    }

    const isOverlapped = handle.appWindow.presenter.kind === AppWindowPresenterKind.Overlapped;
    if (!isOverlapped) {
      handle.appWindow.setPresenterByKind(AppWindowPresenterKind.Overlapped);
    }

    this.applyOverlapped({
      handle,
      state
    });
  }

  setTitle(title: string) {
    const { handle } = this;
    const isAttached = handle !== null;
    if (isAttached) {
      handle.appWindow.title = title;
    }
  }

  close() {
    this.handle?.close();
  }

  open(url: string) {
    void launchUri(url);
  }

  private applyOverlapped({ handle, state }: {
    handle: PageWindow;
    state: WindowState;
  }) {
    const isMinimized = state === WindowState.MINIMIZED;
    if (isMinimized) {
      handle.minimize();
      return;
    }

    const isMaximized = state === WindowState.MAXIMIZED;
    if (isMaximized) {
      handle.maximize();
      return;
    }

    handle.restore();
  }

  // A machine whose session power state cannot be read is taken as awake with its display on.
  private readPower() {
    try {
      return this.power.read();
    } catch {
      return {
        displayStatus: DisplayStatus.On,
        resumeCount: 0
      };
    }
  }

  private notifyChanged() {
    for (const listener of this.listeners) {
      listener.changed();
    }

    flush();
  }

  private detach() {
    for (const stop of this.stops) {
      stop();
    }

    this.stops = [];
    this.handle = null;
  }
}
