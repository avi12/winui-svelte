import type { ComboBox } from "#src/components/generated/bindings.js";
import type { Linker } from "./runtime.svelte.ts";
import { guarded } from "#src/runtime/ui-errors.js";

// A ComboBox whose width is its content's (no Width, in an `auto` column) is as
// wide as the selected item it shows; while its list is open that face is
// empty, so it shrinks to the arrow's width, and WinUI places the list for the
// shrunk box: shifted toward the end of a right-aligned combo, past the window's
// edge. The generator lists the classes whose width is held while their list is
// open (`widthHeldWhileOpen` in its tables). A function of its own rather than a
// Linker method, so an app that uses none of them does not bundle it.

/**
 * Holds the control's width while its drop-down is open (MinWidth at the width
 * it had when it opened), and gives the MinWidth it had back when it closes.
 */
export function holdWidthWhileOpen({ link, control }: {
  link: Linker;
  control: ComboBox;
}) {
  let held: number | null = null;
  const hold = guarded({
    origin: "holding a ComboBox's width while it is open",
    callback() {
      held ??= control.minWidth;
      control.minWidth = Math.max(held, control.actualWidth);
    }
  });
  const giveBack = guarded({
    origin: "giving a ComboBox its width back",
    callback() {
      if (held === null) {
        return;
      }

      control.minWidth = held;
      held = null;
    }
  });
  const stopOpened = control.onDropDownOpened(hold);
  const stopClosed = control.onDropDownClosed(giveBack);
  link.add(() => {
    stopOpened();
    stopClosed();
  });
}
