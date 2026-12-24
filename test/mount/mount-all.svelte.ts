import type { Failure, Report } from "./mount-report.ts";
import { preloadAttachedOwners } from "#src/components/xaml/attached-owners.js";
import type { AttachedOwnerName } from "#src/components/xaml/attached-owners.js";
import { attachedOwners } from "#src/components/generated/attached/owners.js";
import * as bindings from "#src/components/generated/bindings.js";
import { backgroundPlacement, keepInBackground } from "#src/window/events/background.js";
import { runWindow } from "#src/window/index.js";
import { enableElementStyling } from "#src/css/element-styling.js";
import { DispatcherQueue } from "#winui/microsoft/ui/dispatching/DispatcherQueue";
import { Application } from "#winui/microsoft/ui/xaml/Application";
import { Window } from "#winui/microsoft/ui/xaml/Window";
import { loadConnectors, trace } from "#test/mount/harness/connectors.ts";
import type { Connect } from "#test/mount/harness/connectors.ts";
import { Exercise } from "#test/mount/harness/exercise.ts";
import { checkBehaviours } from "#test/mount/harness/behaviours.svelte.ts";
import { checkAttachedBeforeLayout, checkComponentThroughRenderer, statistics } from "#test/mount/harness/renderer.svelte.ts";
import { checkSlotsThroughRenderer } from "#test/mount/harness/slots.svelte.ts";

// The inside of the mount test (mount-all.ts): on the UI thread, every
// generated component is linked to a control it makes, first with no props
// and then with every property at the value it has, every event with a
// handler and every attached property, so a constructor, a property setter or
// an event subscription that throws is found. Then a few behaviours are
// checked: a bindable goes both ways, a changed prop is written again, and
// the conversions build what WinUI takes.

const WINDOW_SIZE = {
  width: 700,
  height: 4000
};

const LAYOUT_MILLISECONDS = 1500;

const ticksPerMillisecond = 10_000n;

// Held until the process ends: a timer whose wrapper is collected stops, and a
// window whose wrapper is collected closes, which ends the run with no report.
const held = new Set<object>();

function launch({ connectors, report, throughRenderer }: {
  connectors: Map<string, Connect>;
  report: (result: Report) => void;
  throughRenderer: readonly ((failures: Failure[]) => void)[];
}) {
  const panel = new bindings.StackPanel();
  const window = new Window();
  held.add(window);
  window.content = panel;
  const exercise = new Exercise(panel);
  checkAttachedBeforeLayout({
    failures: exercise.failures,
    panel
  });
  const only = new RegExp(process.env["WINUI_SVELTE_ONLY"] ?? ".");
  for (const [name, connect] of connectors) {
    if (only.test(name)) {
      exercise.component({
        name,
        connect
      });
    }
  }

  trace("behaviours");
  const behaviours = checkBehaviours({
    connectors,
    failures: exercise.failures
  }) + throughRenderer.length;
  for (const check of throughRenderer) {
    check(exercise.failures);
  }
  trace("show");
  keepInBackground(window.appWindow.id.value);
  window.appWindow.moveAndResize(backgroundPlacement(WINDOW_SIZE));
  window.appWindow.showWithActivation(false);
  trace("shown");
  // Let WinUI measure and arrange what was placed before the verdict.
  const timer = DispatcherQueue.getForCurrentThread().createTimer();
  timer.interval = { duration: BigInt(LAYOUT_MILLISECONDS) * ticksPerMillisecond };
  timer.isRepeating = false;
  timer.onTick(() => {
    const result: Report = {
      ...statistics(),
      mounted: exercise.mounted,
      exercised: exercise.exercised,
      behaviours,
      failures: exercise.failures
    };
    report(result);
    Application.current.exit();
  });
  held.add(timer);
  timer.start();
}

// The fixture loads the owners its markup names (the compiler adds the call);
// the rest are loaded here, for the connectors exercised with every prop.
const FIXTURE_OWNERS = new Set(["Canvas", "Grid"]);

function isUnnamedByFixture(name: string): name is AttachedOwnerName {
  return !FIXTURE_OWNERS.has(name);
}

export async function run(report: (result: Report) => void) {
  // The fixtures write class names into Style props from files that write no class of their own.
  enableElementStyling();
  trace("loading");
  const connectors = await loadConnectors();
  await preloadAttachedOwners(Object.keys(attachedOwners).filter(isUnnamedByFixture));
  trace("loaded");
  await runWindow({
    onStart() {
      launch({
        connectors,
        report,
        throughRenderer: [checkComponentThroughRenderer, checkSlotsThroughRenderer]
      });
    }
  });
}
