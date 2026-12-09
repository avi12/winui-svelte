import type { Position } from "#src/data-transfer/drag/drag-event.js";
import type { DropArgs } from "#src/data-transfer/drag/drop-target.js";
import { clientPointOf } from "#src/data-transfer/native.js";
import { projectAs } from "#winui/lifetime";
import type { WindowId } from "#winui/microsoft/ui/windowing/AppWindow";
import { VisualTreeHelper } from "#winui/microsoft/ui/xaml/media/VisualTreeHelper";
import { UIElement } from "#winui/microsoft/ui/xaml/UIElement";
import { DragDropModifiers } from "#winui/windows/application-model/data-transfer/drag-drop/DragDropModifiers";

// A drag from another app reaches the window as OLE calls (ole-drop-target.ts);
// WinUI's own drop events never fire for it. This routes each call the way
// WinUI routes a drag it does receive: the element under the cursor, then the
// nearest ancestor that is a drop zone answers, and a point outside every zone
// answers "no drop" (the forbidden sign).

const MK_SHIFT = 0x4;

const MK_CONTROL = 0x8;

const MK_ALT = 0x20;

const MK_LBUTTON = 0x1;

const MK_RBUTTON = 0x2;

const MK_MBUTTON = 0x10;

export const FALLBACK_SCALE = 1;

export const HIT_SIZE = 1;

/** What a drop zone answers the window's drags with: the calls of its binding. */
export interface WindowZone {
  enter(args: DropArgs): void;
  over(args: DropArgs): void;
  leave(args: DropArgs): void;
  drop(args: DropArgs): Promise<void>;
}

/** The part of a control's XamlRoot the window needs. */
export interface WindowRoot {
  readonly content: object | null;
  readonly rasterizationScale?: number;
  readonly contentIslandEnvironment?: {
    readonly appWindowId: WindowId;
  };
}

/** The part of a control that tells which window it is in. */
export interface WindowControl {
  readonly xamlRoot?: WindowRoot | null;
  onLoaded?(callback: () => void): () => void;
}

const MODIFIER_OF_KEY = [
  [MK_SHIFT, DragDropModifiers.Shift],
  [MK_CONTROL, DragDropModifiers.Control],
  [MK_ALT, DragDropModifiers.Alt],
  [MK_LBUTTON, DragDropModifiers.LeftButton],
  [MK_MBUTTON, DragDropModifiers.MiddleButton],
  [MK_RBUTTON, DragDropModifiers.RightButton]
] as const;

/**
 * The modifier keys held, from the OLE key state.
 *
 */
export function modifiersOf(keys: number) {
  let modifiers = 0;
  for (const [key, modifier] of MODIFIER_OF_KEY) {
    const isHeld = (keys & key) !== 0;
    if (isHeld) {
      modifiers |= modifier;
    }
  }

  return modifiers;
}

/**
 * The visual parent of a control.
 *
 */
export function parentOf(node: object) {
  const parent: object | null | undefined = VisualTreeHelper.getParent(projectAs(node, UIElement));
  return parent ?? null;
}

// A screen point in the window content's device-independent pixels.
/**
 * A screen point in the client coordinates of a window, in DIPs.
 *
 */
export function clientDipOf({ hwnd, point, scale }: {
  hwnd: bigint;
  point: Position;
  scale: number;
}) {
  const client = clientPointOf({
    hwnd,
    point
  });
  return {
    x: client.x / scale,
    y: client.y / scale
  };
}

/**
 * A window point in the coordinates of a control.
 *
 */
export function positionIn({ content, relativeTo, local }: {
  content: object | null;
  relativeTo: object;
  local: Position;
}) {
  const hasNoContent = content === null;
  if (hasNoContent) {
    return local;
  }

  const toTarget = projectAs(content, UIElement).transformToVisual(projectAs(relativeTo, UIElement));
  const { x, y } = toTarget.transformPoint(local);
  return {
    x,
    y
  };
}
