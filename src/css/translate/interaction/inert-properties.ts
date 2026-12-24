import { type GroupInput, OUTPUT_WRITE, type PropertyGroup, setter } from "#src/css/translate/engine/property-kit.js";

// `interactivity: inert`: an element and everything in it that takes no
// pointer, no focus and no place in the accessibility tree. The pointer is
// WinUI's IsHitTestVisible, which holds for what is inside; the focus and the
// accessibility tree are each element's own, so a window's host sees to them.

const INTERACTIVITY = "interactivity";
const INERT_TARGET = "inert";
const AUTO = "auto";
const INERT = "inert";

/** The member of this group. */
export const INERT_MEMBERS = [INTERACTIVITY];

/** What a window does for an inert element: the seam of the write handler. */
export interface InertHost {
  /** Takes what is in the control out of the tab order and the accessibility tree; returns what gives it back. */
  isolate(control: object): () => void;
}

function lower(input: GroupInput) {
  const reader = input.reading(INTERACTIVITY);
  const value = reader.keyword({
    token: reader.declaration.value.trim(),
    choices: new Map([[AUTO, AUTO], [INERT, INERT]])
  });
  return value === INERT ? [setter({
    property: "IsHitTestVisible",
    value: "False"
  }), {
    kind: OUTPUT_WRITE,
    target: INERT_TARGET,
    value
  } as const] : [];
}

/** The group of `interactivity`. `host` is a window's; the build needs none. */
export function inertGroups(host?: InertHost) {
  return [{
    members: INERT_MEMBERS,
    lower,
    writes: {
      [INERT_TARGET]: ({ control }) => host?.isolate(control) ?? null
    }
  }] satisfies PropertyGroup[];
}
