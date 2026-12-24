import { MediaPresentation, WindowDisplayState } from "#src/css/media/features.js";
import type { PresentedWindow } from "#src/css/runtime/queries/environment.js";
import { AppWindow, AppWindowPresenterKind, FrameworkElement, OverlappedPresenter, projectAs } from "#src/winui.js";

// Microsoft.UI.Windowing.OverlappedPresenterState: Maximized 0, Minimized 1, Restored 2.
const MAXIMIZED = 0;
const MINIMIZED = 1;

const PRESENTATIONS: ReadonlyMap<number, MediaPresentation> = new Map([
  [AppWindowPresenterKind.FullScreen, MediaPresentation.fullScreen],
  [AppWindowPresenterKind.CompactOverlay, MediaPresentation.compactOverlay]
]);

const DISPLAY_STATES: ReadonlyMap<number, WindowDisplayState> = new Map([
  [MAXIMIZED, WindowDisplayState.maximized],
  [MINIMIZED, WindowDisplayState.minimized]
]);

// The presenter of a window in a frame; the other two kinds have no state and no edges.
function overlappedOf({ presenter }: AppWindow) {
  const isOverlapped = presenter.kind === AppWindowPresenterKind.Overlapped;
  return isOverlapped ? projectAs(presenter, OverlappedPresenter) : null;
}

function displayStateOf(appWindow: AppWindow) {
  const overlapped = overlappedOf(appWindow);
  const isFramed = overlapped !== null;
  if (isFramed) {
    return DISPLAY_STATES.get(overlapped.state) ?? WindowDisplayState.normal;
  }

  const isFullScreen = appWindow.presenter.kind === AppWindowPresenterKind.FullScreen;
  return isFullScreen ? WindowDisplayState.fullscreen : WindowDisplayState.normal;
}

/**
 * The window a control is in, as `display-mode`, `display-state` and
 * `resizable` ask about it: read from its presenter, and heard of from
 * `AppWindow.Changed`, which every move and resize raises too, so a watcher is
 * called for another answer alone.
 *
 * @param control - A FrameworkElement.
 * @returns The answers, or null while the control is in no window.
 */
export function presentedWindow(control: object) {
  const windowId = projectAs(control, FrameworkElement).xamlRoot?.contentIslandEnvironment?.appWindowId;
  const isDetached = windowId === undefined;
  if (isDetached) {
    return null;
  }

  const appWindow = AppWindow.getFromWindowId(windowId);
  const answers = {
    presentation: () => PRESENTATIONS.get(appWindow.presenter.kind) ?? MediaPresentation.windowed,
    displayState: () => displayStateOf(appWindow),
    isResizable: () => overlappedOf(appWindow)?.isResizable ?? false
  };
  function told() {
    return [answers.presentation(), answers.displayState(), answers.isResizable()].join();
  }

  return {
    ...answers,
    watch(callback) {
      let last = told();
      return appWindow.onChanged(() => {
        const now = told();
        const isChanged = now !== last;
        last = now;

        if (isChanged) {
          callback();
        }
      });
    }
  } satisfies PresentedWindow;
}
