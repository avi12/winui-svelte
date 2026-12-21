// What a panel's own layout logic (a Grid's implicit tracks) listens to: the
// children the renderer placed in it, and the tracks a style or prop defined.
// The watcher is registered by the panel's component, so an app that has no
// such panel bundles nothing more than this map.

/** Why the panel is told: its children changed, or its explicit tracks were defined anew. */
export const PanelChange = {
  CHILDREN: "children",
  TRACKS: "tracks"
} as const;

/** Why the panel is told (`PanelChange`). */
export type PanelChange = typeof PanelChange[keyof typeof PanelChange];

const watchers = new WeakMap<object, (change: PanelChange) => void>();

/** Has `onChange` run when the panel's children or its tracks change; returns the function that stops it. */
export function watchPanel({ control, onChange }: {
  control: object;
  onChange: (change: PanelChange) => void;
}) {
  watchers.set(control, onChange);
  return () => {
    watchers.delete(control);
  };
}

/** Tells the panel's watcher, if it has one, that its children or tracks changed. */
export function panelChanged({ control, change }: {
  control: object;
  change: PanelChange;
}) {
  watchers.get(control)?.(change);
}
