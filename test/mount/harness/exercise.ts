import type { Counts, Failure } from "#test/mount/mount-report.ts";
import * as bindings from "#src/components/generated/bindings.js";
import { read } from "#src/renderer/host/values/reflect.js";
import { describe, isConstructor, isElement, trace } from "#test/mount/harness/connectors.ts";
import type { Connect } from "#test/mount/harness/connectors.ts";
import { emptySample, link, sampleOf } from "#test/mount/harness/samples.svelte.ts";
import type { Sample } from "#test/mount/harness/samples.svelte.ts";

// Controls made, mounted and set like the rest, but WinUI fails fast (a native
// crash, no exception) when one is laid out in a plain panel: each draws
// itself for an owner that hands it its parts (a list view's item, a Pivot, a
// map), so the test does not place them.
const needsOwnerToLayOut = new Set([
  "GridViewItemPresenter",
  "ListViewItemPresenter",
  "MapControl",
  "PivotPanel",
  "RevealListViewItemPresenter",
  "WebView2",
  "WrapGrid"
]);

export class Exercise {
  readonly failures: Failure[] = [];
  readonly exercised: Counts = {
    properties: 0,
    events: 0,
    attached: 0,
    bindables: 0
  };
  mounted = 0;
  private readonly panel: bindings.StackPanel;

  constructor(panel: bindings.StackPanel) {
    this.panel = panel;
  }

  private attempt({ name, step, action }: {
    name: string;
    step: string;
    action: () => void;
  }) {
    trace(`${name}: ${step}`);
    try {
      action();
      return true;
    } catch (error) {
      this.failures.push({
        name,
        step,
        message: error instanceof Error ? error.message : String(error)
      });
      return false;
    }
  }

  component({ name, connect }: {
    name: string;
    connect: Connect;
  }) {
    trace(`${name}`);
    const controlClass = read(bindings, name);
    if (!isConstructor(controlClass)) {
      this.failures.push({
        name,
        step: "bindings",
        message: "the bindings export no class of this name"
      });
      return;
    }

    const holder: { control: object | null } = { control: null };
    this.attempt({
      name,
      step: "constructor",
      action() {
        holder.control = new controlClass();
      }
    });
    const made = holder.control;
    if (!made) {
      return;
    }

    const isLinked = this.attempt({
      name,
      step: "default props",
      action: () => link({
        connect,
        name,
        control: new controlClass(),
        sample: emptySample()
      })
    });
    // Every value is the control's own default, so an object it holds (its
    // resources, its transitions) goes back to the control that holds it.
    const sample = sampleOf({
      name,
      control: made,
      only: null
    });
    const isFull = this.attempt({
      name,
      step: "all props",
      action: () => link({
        connect,
        name,
        control: made,
        sample
      })
    });
    if (isFull) {
      this.exercised.properties += sample.counts.properties;
      this.exercised.events += sample.counts.events;
      this.exercised.attached += sample.counts.attached;
      this.exercised.bindables += sample.counts.bindables;
    } else {
      this.bisect({
        name,
        connect,
        controlClass,
        sample
      });
    }

    const isFullyMounted = isLinked && isFull;
    if (isFullyMounted) {
      this.mounted++;
    }

    const isPlaced = new RegExp(process.env["WINUI_SVELTE_PLACE"] ?? ".").test(name) && !needsOwnerToLayOut.has(name);
    // A text element (Run, Bold) is placed in a text block, not a panel.
    const canPlace = isPlaced && isElement(made);
    if (canPlace) {
      const element = made;
      this.attempt({
        name,
        step: "place in a panel",
        action: () => this.panel.children.append(element)
      });
    }
  }

  // Which key made the full mount fail: each one alone, and when every one
  // alone is fine, the smallest set that still fails together (the keys
  // dropped one at a time while it fails).
  private bisect({ name, connect, controlClass, sample }: {
    name: string;
    connect: Connect;
    controlClass: new () => object;
    sample: Sample;
  }) {
    const keys = [...Object.keys(sample.props), ...Object.keys(sample.state)];
    function fails(subset: string[]) {
      const control = new controlClass();
      try {
        link({
          connect,
          name,
          control,
          sample: sampleOf({
            name,
            control,
            only: new Set(subset)
          })
        });
        return false;
      } catch {
        return true;
      }
    }

    let isAnyAloneFailing = false;
    for (const key of keys) {
      const control = new controlClass();
      const isFine = this.attempt({
        name,
        step: `${key} = ${describe(sample.props[key] ?? sample.state[key])}`,
        action: () => link({
          connect,
          name,
          control,
          sample: sampleOf({
            name,
            control,
            only: new Set([key])
          })
        })
      });
      isAnyAloneFailing = isAnyAloneFailing || !isFine;
    }

    if (!isAnyAloneFailing) {
      let minimal = keys;
      for (const key of keys) {
        const without = minimal.filter(candidate => candidate !== key);
        if (fails(without)) {
          minimal = without;
        }
      }

      this.failures.push({
        name,
        step: "together",
        message: `these fail together, though each alone is fine: ${minimal.join(", ")}`
      });
    }
  }
}
