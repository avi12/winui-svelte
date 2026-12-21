import { anchoredBounds, anchorSidesOf, fittedSize } from "#src/window/placement/anchor.js";
import type { SizeToContent, WindowAnchor, WindowBounds, WindowLimits, WindowSize } from "#src/window/placement/anchor.js";

// A borderless window sized to its content and anchored at a corner other
// than its top left moves every time it resizes, and its content is drawn a
// frame or two after the move: for those frames the old picture shows at the
// new place, a jump. A held frame instead keeps the window where it is, larger
// than the content, and clips it to the content's rectangle at the anchor
// corner: a change of size changes only the clip, and the content is never
// drawn anywhere else. The window moves only when the content outgrows it,
// and then with room to spare.

/**
 * The part of `content` (device pixels from the window's top left) that
 * `shown` names (device pixels from the content's top left): their
 * intersection, empty (0 wide) when they do not meet.
 */
export function shownPart({ content, shown }: {
  content: WindowBounds;
  shown: WindowBounds;
}) {
  const left = Math.max(content.x, content.x + shown.x);
  const top = Math.max(content.y, content.y + shown.y);
  const right = Math.min(content.x + content.width, content.x + shown.x + shown.width);
  const bottom = Math.min(content.y + content.height, content.y + shown.y + shown.height);
  return {
    x: left,
    y: top,
    width: Math.max(0, right - left),
    height: Math.max(0, bottom - top)
  };
}

/** The smallest rectangle that holds both `first` and `second`. */
export function boundsUnion({ first, second }: {
  first: WindowBounds;
  second: WindowBounds;
}) {
  const left = Math.min(first.x, second.x);
  const top = Math.min(first.y, second.y);
  return {
    x: left,
    y: top,
    width: Math.max(first.x + first.width, second.x + second.width) - left,
    height: Math.max(first.y + first.height, second.y + second.height) - top
  };
}

// How much larger than the content a held frame grows, so the next growth fits
const HEADROOM = 1.5;

// A side the content first takes: the limit when the app set one, else the
// content's own
function limitedSide({ content, most }: {
  content: number;
  most: number;
}) {
  const isLimited = Number.isFinite(most);
  return isLimited ? Math.max(content, most) : content;
}

// A side of the held window: unchanged while the content fits, else grown to
// `most` when the app set one (so it never grows again), or past the content
// by HEADROOM; never short of the content
function heldSide({ content, current, most }: {
  content: number;
  current: number;
  most: number;
}) {
  const isFitting = content <= current;
  if (isFitting) {
    return current;
  }

  const isLimited = Number.isFinite(most);
  if (isLimited) {
    return limitedSide({
      content,
      most
    });
  }

  return Math.max(content, Math.ceil(content * HEADROOM));
}

/**
 * The window's bounds to move to (null to stay) and its clip, in device pixels
 * from the window's top left, for content that asks for `desired` (frame
 * included): the window keeps `bounds` while the content fits in it, else it
 * grows by `HEADROOM`, anchored at `anchor`, within `limits`; the clip is the
 * content's rectangle at the anchor corner. The sides `mode` leaves alone keep
 * the window's size. The first time (`isFirst`), the window takes the
 * content's size wherever it opened, or the limit on a side that has one, so
 * that it never grows (a growth moves the window, which shows the old picture
 * out of place for a frame or two).
 */
export function heldFrame({ bounds, desired, mode, anchor, limits, isFirst = false }: {
  bounds: WindowBounds;
  desired: WindowSize;
  mode: SizeToContent;
  anchor: WindowAnchor;
  limits: WindowLimits;
  isFirst?: boolean;
}) {
  const content = fittedSize({
    bounds,
    desired,
    mode,
    limits
  });
  const isFitting = content.width <= bounds.width && content.height <= bounds.height;
  const isExact = content.width === bounds.width && content.height === bounds.height;
  const isFirstFit = isFirst && !isExact;
  const firstFit = isFirstFit ? anchoredBounds({
    bounds,
    size: {
      width: limitedSide({
        content: content.width,
        most: limits.maxWidth
      }),
      height: limitedSide({
        content: content.height,
        most: limits.maxHeight
      })
    },
    anchor
  }) : null;
  const grown = isFitting || isFirst ? null : anchoredBounds({
    bounds,
    size: {
      width: heldSide({
        content: content.width,
        current: bounds.width,
        most: limits.maxWidth
      }),
      height: heldSide({
        content: content.height,
        current: bounds.height,
        most: limits.maxHeight
      })
    },
    anchor
  });
  const held = firstFit ?? grown;
  const frame = held ?? bounds;
  const { isRight, isBottom } = anchorSidesOf(anchor);
  return {
    bounds: held,
    clip: {
      x: isRight ? frame.width - content.width : 0,
      y: isBottom ? frame.height - content.height : 0,
      width: content.width,
      height: content.height
    }
  };
}
