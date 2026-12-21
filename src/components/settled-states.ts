import { FrameworkElement, projectAs, VisualStateManager, VisualTreeHelper } from "#src/components/generated/bindings.js";
import type { Control } from "#src/components/generated/bindings.js";
import type { Linker } from "./runtime.svelte.ts";
import { guarded } from "#src/runtime/ui-errors.js";

// Some templates animate a state's own storyboard, not only the transitions
// between states: ToggleSwitch's On state fades its "on" colours in over 83ms,
// so a switch on from the start is drawn the first time with its knob on the
// right in the grey "off" colours, which then fade to the accent. A XAML app
// shows the same. The generator lists the classes whose first states are put
// at their end once the control has loaded (`settledOnFirstLoad` in its
// tables), before anything is drawn. A function of its own rather than a
// Linker method, so an app that uses none of them does not bundle it.

function skipToEnd(control: Control) {
  const hasTemplate = VisualTreeHelper.getChildrenCount(control) > 0;
  if (!hasTemplate) {
    return;
  }

  const root = projectAs(VisualTreeHelper.getChild(control, 0), FrameworkElement);
  const groups = VisualStateManager.getVisualStateGroups(root);
  const hasGroups = groups !== null;
  if (!hasGroups) {
    return;
  }

  const states = Array.from({ length: groups.size }, (_, i) => groups.getAt(i).currentState);
  for (const state of states) {
    state?.storyboard?.skipToFill();
  }
}

/**
 * Puts the visual states the control shows when it first loads at their end,
 * so the first frame shows its props with no animation to them.
 */
export function settleStatesOnFirstLoad({ link, control }: {
  link: Linker;
  control: Control;
}) {
  let isWaiting = true;
  const settle = guarded({
    origin: "settling the first visual states",
    callback() {
      stop();
      skipToEnd(control);
    }
  });
  const stopLoaded = control.onLoaded(settle);
  function stop() {
    if (isWaiting) {
      isWaiting = false;
      stopLoaded();
    }
  }

  link.add(stop);
}
