import AttachedFixture from "#test/components/Attached.fixture.svelte";
import type { Failure, Report } from "#test/mount/mount-report.ts";
import * as bindings from "#src/components/generated/bindings.js";
import { levels } from "#src/components/generated/metadata.js";
import ToggleSwitch from "#src/components/generated/ToggleSwitch.svelte";
import { mountControl } from "#src/renderer/host/mount.svelte.js";
import { read } from "#src/renderer/host/values/reflect.js";
import { componentNames } from "#test/mount/harness/connectors.ts";

const ATTACHED_CANVAS_LEFT = 7;

const ATTACHED_CANVAS_TOP = 9;

const ATTACHED_GRID_CELL = 1;

export function statistics() {
  const all = Object.values(levels);
  const totals = {
    properties: 0,
    events: 0,
    attached: 0,
    bindables: 0
  };
  for (const level of all) {
    totals.properties += level.properties.length;
    totals.events += level.events.length;
    totals.attached += Object.keys(level.attached).length;
    totals.bindables += level.bindables.length;
  }

  return {
    components: componentNames().length,
    ...totals
  } satisfies Pick<Report, "components" | "properties" | "events" | "attached" | "bindables">;
}

// What a Canvas child and a Grid child hold when WinUI first lays them out:
// the attached properties are written by then, not a moment after (this runs
// before anything else has loaded an attached owner, so the import is cold).
export function checkAttachedBeforeLayout({ failures, panel }: {
  failures: Failure[];
  panel: bindings.StackPanel;
}) {
  const children: Partial<Record<string, bindings.FrameworkElement>> = {};
  const mounted = mountControl({
    component: AttachedFixture,
    props: {
      onFound({ name, native }: {
        name: string;
        native: object;
      }) {
        children[name] = bindings.projectAs(native, bindings.FrameworkElement);
      }
    }
  });
  panel.children.append(mounted.root);
  const canvasChild = children["canvasChild"];
  const gridChild = children["gridChild"];
  const isFound = canvasChild !== undefined && gridChild !== undefined;
  if (!isFound) {
    failures.push({
      name: "behaviour: attached properties before layout",
      step: "mount",
      message: "the fixture's controls were not found"
    });
    return;
  }

  function verify({ step, canvasPlaced, gridPlaced }: {
    step: string;
    canvasPlaced: bindings.FrameworkElement;
    gridPlaced: bindings.FrameworkElement;
  }) {
    const placements = [
      ["Canvas.Left", bindings.Canvas.getLeft(canvasPlaced), ATTACHED_CANVAS_LEFT],
      ["Canvas.Top", bindings.Canvas.getTop(canvasPlaced), ATTACHED_CANVAS_TOP],
      ["Grid.Row", bindings.Grid.getRow(gridPlaced), ATTACHED_GRID_CELL],
      ["Grid.Column", bindings.Grid.getColumn(gridPlaced), ATTACHED_GRID_CELL]
    ] as const;
    for (const [property, actual, expected] of placements) {
      const isPlaced = actual === expected;
      if (!isPlaced) {
        failures.push({
          name: "behaviour: attached properties before layout",
          step,
          message: `${property} is ${actual}, not ${expected}`
        });
      }
    }
  }

  const placed = {
    canvasPlaced: canvasChild,
    gridPlaced: gridChild
  };
  verify({
    step: "after the flush",
    ...placed
  });
  canvasChild.onLoaded(() => verify({
    step: "loaded",
    ...placed
  }));
}

// A generated .svelte component through the renderer, as an app would use it.
export function checkComponentThroughRenderer(failures: Failure[]) {
  try {
    let toggles = 0;
    const mounted = mountControl({
      component: ToggleSwitch,
      props: {
        isOn: true,
        header: "Hi",
        ontoggled() {
          toggles++;
        }
      }
    });
    const isSwitchOn = read(mounted.root, "isOn") === true;
    if (!isSwitchOn) {
      throw new Error("<ToggleSwitch isOn> did not turn the switch on");
    }

    mounted.set({ isOn: false });

    const isSwitchOff = read(mounted.root, "isOn") === false;
    if (!isSwitchOff) {
      throw new Error("a changed isOn prop did not reach the switch");
    }

    const hasHandlerRun = toggles !== 0;
    if (!hasHandlerRun) {
      throw new Error("ontoggled was not called when the prop turned the switch off");
    }
  } catch (error) {
    failures.push({
      name: "behaviour: ToggleSwitch.svelte through the renderer",
      step: "check",
      message: error instanceof Error ? error.message : String(error)
    });
  }
}
