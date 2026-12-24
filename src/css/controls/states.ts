// The states beyond the pointer's and the focus's (`:read-only`, `:open`,
// `:playing`, `:invalid`), apart from the entry (index.ts) so a window's
// bundle carries them only when a sheet asks one: the module such a compiled
// sheet imports.

import { withVisualParents } from "#src/css/runtime/queries/visual-parent.js";
import { controlStateSupport } from "#src/css/runtime/states/control-states.js";
import { provideStates } from "#src/css/runtime/runtime.js";

/** Gives the runtime the states a control's properties, its player or its form tell. It adds no property. */
export function stateGroups() {
  provideStates(input => {
    const support = controlStateSupport(input);
    return support === null ? null : {
      ...support,
      watch: ({ native, ...watched }) => support.watch?.({
        ...watched,
        native: withVisualParents(native)
      }) ?? []
    };
  });
  return [];
}
