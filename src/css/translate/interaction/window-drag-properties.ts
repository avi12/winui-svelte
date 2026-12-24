import { type GroupInput, OUTPUT_WRITE, type PropertyGroup } from "#src/css/translate/engine/property-kit.js";

// `window-drag: move`: an element the window is dragged by, as by its title
// bar. Windows is told where it is as a caption region of the window, and an
// element in it that takes the pointer itself (`none`) as a hole in that region.

const WINDOW_DRAG = "window-drag";

/** What `window-drag` says of an element. */
export const WindowDrag = {
  MOVE: "move",
  NONE: "none"
} as const;

/** One of the values in `WindowDrag`. */
export type WindowDrag = (typeof WindowDrag)[keyof typeof WindowDrag];

const CHOICES: ReadonlyMap<string, WindowDrag> = new Map(Object.values(WindowDrag).map(value => [value, value]));

/** The member of this group. */
export const WINDOW_DRAG_MEMBERS = [WINDOW_DRAG];

/** What a window does with the elements it is dragged by: the seam of the write handler. */
export interface WindowDragHost {
  /** Makes where the control is a part of the window that drags it, or one that does not; returns what undoes it. */
  mark(input: {
    control: object;
    drag: WindowDrag;
  }): () => void;
}

function lower(input: GroupInput) {
  const reader = input.reading(WINDOW_DRAG);
  const value = reader.keyword({
    token: reader.declaration.value.trim(),
    choices: CHOICES
  });
  return value === null ? [] : [{
    kind: OUTPUT_WRITE,
    target: WINDOW_DRAG,
    value
  } as const];
}

/** The group of `window-drag`. `host` is a window's; the build needs none. */
export function windowDragGroups(host?: WindowDragHost) {
  return [{
    members: WINDOW_DRAG_MEMBERS,
    lower,
    writes: {
      [WINDOW_DRAG]({ control, value }) {
        const drag = CHOICES.get(value);
        const isMarked = host !== undefined && drag !== undefined;
        return isMarked ? host.mark({
          control,
          drag
        }) : null;
      }
    }
  }] satisfies PropertyGroup[];
}
