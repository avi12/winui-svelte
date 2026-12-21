import { clipToRoundedRectangle } from "#src/window/native.js";
import type { WindowBounds } from "#src/window/placement/anchor.js";
import { boundsUnion } from "#src/window/placement/held-frame.js";
import { CompositionTarget } from "#winui/microsoft/ui/xaml/media/CompositionTarget";

// The layout that changes a window's clip is drawn a frame or two after it:
// a clip set at once cuts the old picture (a shrink) or the new one where the
// old still shows (a move). So a changed clip first covers both the old and
// the new rectangle, and takes the new one alone once the new layout is on
// screen.

// Frames until the layout that changed the clip is on screen: the one that
// draws it, and the one that presents it
const FRAMES_TO_SCREEN = 2;

/**
 * A window's clip that follows a change of layout without cutting what is on
 * screen: the change is applied as the union of the old and new rectangles,
 * and narrowed to the new one `FRAMES_TO_SCREEN` frames later.
 */
export class SettledClip {
  private shown: WindowBounds | null = null;

  private stopWaiting: (() => void) | null = null;

  /** Clips `hwnd` to `clip` with corners of `radius` (device pixels). */
  apply({ hwnd, clip, radius }: {
    hwnd: bigint;
    clip: WindowBounds;
    radius: number;
  }) {
    this.stopWaiting?.();
    const { shown } = this;
    const isSame = shown !== null && shown.x === clip.x && shown.y === clip.y && shown.width === clip.width && shown.height === clip.height;
    const isFirst = shown === null || shown.width <= 0 || shown.height <= 0;
    if (isSame || isFirst) {
      this.shown = clip;
      clipToRoundedRectangle({
        hwnd,
        ...clip,
        radius
      });
      return;
    }

    clipToRoundedRectangle({
      hwnd,
      ...boundsUnion({
        first: shown,
        second: clip
      }),
      radius
    });
    this.shown = clip;
    let frames = 0;
    const token = CompositionTarget.add_Rendering(() => {
      frames += 1;
      const isOnScreen = frames > FRAMES_TO_SCREEN;
      if (!isOnScreen) {
        return;
      }

      this.stopWaiting?.();
      clipToRoundedRectangle({
        hwnd,
        ...clip,
        radius
      });
    });
    this.stopWaiting = () => {
      CompositionTarget.remove_Rendering(token);
      this.stopWaiting = null;
    };
  }

  /** Forgets the clip, after the window's region was taken away. */
  reset() {
    this.stopWaiting?.();
    this.shown = null;
  }
}
