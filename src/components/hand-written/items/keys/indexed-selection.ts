import type { SelectedVector } from "./key-selection.ts";

// The selection of a control that selects by place (ItemsView): what it has
// selected is read only, and it is changed through Select(index).

/** The part of such a control this module uses. */
export interface IndexSelectable {
  readonly size: number;
  keyAt(index: number): string;
  select(index: number): void;
  deselectAll(): void;
}

/** The control's selection as the vector of keys `KeySelection` reads and writes. */
export function indexedSelection({ control, order }: {
  control: IndexSelectable;
  /** The keys in the order the control shows them. */
  order: () => readonly string[];
}) {
  return {
    get size() {
      return control.size;
    },
    getAt: index => control.keyAt(index),
    clear: () => control.deselectAll(),
    append(key) {
      const index = order().indexOf(key);
      const isShown = index !== -1;
      if (isShown) {
        control.select(index);
      }
    }
  } satisfies SelectedVector<string>;
}
