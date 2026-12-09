import { runVirtualLayout } from "./layout-codec.ts";
import { onModulesSwapped } from "./on-swap.ts";
import type { VirtualLayout } from "./layout-types.ts";
import { loadedDotnetLibraries } from "#src/dotnet/loading/libraries.js";
import { control } from "#src/renderer/host/control.js";
import { reportUiError } from "#src/runtime/ui-errors.js";
import type { ItemsRepeater } from "#winui/microsoft/ui/xaml/controls/ItemsRepeater";

const ERROR_ORIGIN = "virtualLayout";
const NOTHING_SHOWN = "0,0";

const latest = new WeakMap<ItemsRepeater, { layout: VirtualLayout }>();

/**
 * An attachment that lays an `ItemsRepeater` out by `layout`:
 * `<ItemsRepeater {@attach virtualLayout(rows)}>`. A new function lays it out again.
 */
export function virtualLayout(layout: VirtualLayout) {
  return control<ItemsRepeater>(repeater => {
    const known = latest.get(repeater);
    if (known) {
      known.layout = layout;
      repeater.invalidateMeasure();
      return onModulesSwapped(() => repeater.invalidateMeasure());
    }

    const holder = { layout };
    latest.set(repeater, holder);
    loadedDotnetLibraries().setRepeaterLayout({
      element: repeater,
      measure(request) {
        // An exception must not travel back into .NET.
        try {
          return runVirtualLayout({
            layout: holder.layout,
            request
          });
        } catch (error) {
          reportUiError({
            error,
            origin: ERROR_ORIGIN
          });
          return NOTHING_SHOWN;
        }
      }
    });
    return onModulesSwapped(() => repeater.invalidateMeasure());
  });
}
