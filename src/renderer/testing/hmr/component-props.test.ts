import { IS_FORGETTING, savedComponents } from "#src/renderer/testing/hmr/saved-components.js";
import assert from "node:assert/strict";
import { after, test } from "node:test";

// The props of a component that goes on while its parent is saved: the ones
// the new version adds, leaves out, binds and binds no more. The control is
// linked as a generated component links its own.

const { hot, swap, versions } = await savedComponents();
const { flushSync } = await import("svelte");
const { registerControls } = await import("#src/renderer/host/host.js");
const { mountControl } = await import("#src/renderer/host/mount.svelte.js");
after(() => hot.remove());

const PACKAGE_SOURCE = new URL("../../../", import.meta.url).href;
const EXTENSION = import.meta.filename.endsWith(".ts") ? "ts" : "js";
const DEFAULT_LEVEL = 5;

const gauges: Gauge[] = [];

// A control with a dependency property (level), one that is none (title), an
// event, and a value the user changes.
class Gauge {
  static readonly levelProperty = "level";
  level = DEFAULT_LEVEL;
  value = 0;
  // What the renderer knows an element by
  readonly margin = null;
  private text = "untitled";
  private readonly changed = new Set<() => void>();
  private readonly pressed = new Set<(...values: unknown[]) => void>();

  constructor() {
    gauges.push(this);
  }

  get title() {
    return this.text;
  }

  set title(text) {
    this.text = text;
  }

  clearValue(property: unknown) {
    assert.equal(property, Gauge.levelProperty);
    this.level = DEFAULT_LEVEL;
  }

  onChanged(handler: () => void) {
    this.changed.add(handler);
    return () => this.changed.delete(handler);
  }

  onPressed(handler: (...values: unknown[]) => void) {
    this.pressed.add(handler);
    return () => this.pressed.delete(handler);
  }

  press() {
    for (const handler of this.pressed) {
      handler(this, "args");
    }
  }

  turn(value: number) {
    this.value = value;
    for (const handler of this.changed) {
      handler();
    }

    flushSync();
  }
}

registerControls({ gauge: Gauge });

await hot.load({
  name: "Gauge.svelte",
  source: `<script>
import { untrack } from "svelte";
import { Linker } from "${PACKAGE_SOURCE}components/runtime.svelte.${EXTENSION}";
import { control, linkedAttributes } from "${PACKAGE_SOURCE}renderer/host/control.${EXTENSION}";
let { value = $bindable(), ...rest } = $props();
const bound = { get value() { return value; }, set value(next) { value = next; } };
const link = control(native => untrack(() => {
  const linker = new Linker();
  linker.plain({ props: rest, control: native, keys: ["title", "level"] });
  linker.events({ props: rest, control: native, names: ["Pressed"] });
  linker.bindable({ bound, key: "value", access: { read: () => native.value, write: next => { native.value = next; } }, subscribers: [handler => native.onChanged(handler)] });
  return () => linker.dispose();
}));
</script>
<gauge {...linkedAttributes({ props: rest, link })}></gauge>`
});

// Shows a version of a parent for each markup, and gives the one control all of them have.
async function shownGauge({ name, markups }: { readonly name: string; readonly markups: readonly string[] }) {
  const { first, rest } = await versions({
    name,
    sources: markups.map(markup => `<script>
import Gauge from "./Gauge.svelte";
let { note } = $props();
let amount = $state(1);
function raise() { amount += 1; }
$effect(() => note(amount));
</script>
${markup}`)
  });
  const log: unknown[] = [];
  gauges.length = 0;
  const mounted = mountControl({
    component: first,
    props: {
       note: (value: unknown) => log.push(value) 
    }
  });
  flushSync();
  const [gauge] = gauges;
  assert.ok(gauge !== undefined);
  return {
    gauge,
    log,
    unmount: () => mounted.unmount(),
    async save() {
      const next = rest.shift();
      assert.ok(next !== undefined);
      swap({
        mounted: first,
        next
      });
      // A property is given back once the bindings are looked for
      await new Promise(resolve => setTimeout(resolve, RESET_MILLISECONDS));
      flushSync();
      assert.equal(mounted.root, gauge, "the control was made again");
    }
  };
}

const RESET_MILLISECONDS = 50;

test("a prop a save adds is written to the control, followed, and given back when a save removes it", async () => {
  const { gauge, save } = await shownGauge({
    name: "Added.svelte",
    markups: [
      "<Gauge />",
      "<Gauge level={amount} title=\"set\" onpressed={raise} />",
      "<Gauge title=\"set\" />",
      "<Gauge />",
      "<Gauge level={amount + 1} />"
    ]
  });
  assert.deepEqual([gauge.level, gauge.title], [DEFAULT_LEVEL, "untitled"]);
  await save();
  assert.deepEqual([gauge.level, gauge.title], [1, "set"]);
  gauge.press();
  flushSync();
  assert.equal(gauge.level, 2);
  await save();
  assert.deepEqual([gauge.level, gauge.title], [DEFAULT_LEVEL, "set"]);
  gauge.press();
  flushSync();
  await save();
  assert.deepEqual([gauge.level, gauge.title], [DEFAULT_LEVEL, "untitled"]);
  await save();
  assert.equal(gauge.level, 2 + 1);
});

test("a prop a save binds is written back, and one it binds no more is the component's own", async () => {
  const { gauge, log, save } = await shownGauge({
    name: "Bound.svelte",
    markups: [
      "<Gauge value={amount} />",
      "<Gauge bind:value={amount} />",
      "<Gauge value={amount} />",
      "<Gauge />"
    ]
  });
  const turned = [7, 8, 9] as const;
  gauge.turn(turned[0]);
  assert.deepEqual(log, [1]);
  await save();
  gauge.turn(turned[1]);
  assert.equal(log.at(-1), turned[1]);
  await save();
  gauge.turn(turned[2]);
  assert.equal(log.at(-1), turned[1]);
  assert.equal(gauge.value, turned[2]);
  await save();
  assert.equal(gauge.value, 0);
});

test("a control that could not be linked without a prop is once the parent is saved with it", { skip: IS_FORGETTING }, async () => {
  const { first: middleFirst, rest: [middleNext] } = await versions({
    name: "Middle.svelte",
    sources: ["", "level={given.person.level}"].map(level => `<script>import Gauge from "./Gauge.svelte"; let { ...given } = $props();</script><Gauge ${level} />`)
  });
  const { first, rest: [next] } = await versions({
    name: "Outer.svelte",
    sources: ["", "person={{ level: 9 }}"].map(props => `<script>import Middle from "./Middle.svelte";</script><Middle ${props} />`)
  });
  assert.ok(middleNext !== undefined && next !== undefined);
  mountControl({
    component: first,
    props: {}
  });
  flushSync();
  assert.throws(
    () => swap({
      mounted: middleFirst,
      next: middleNext
    }), /level/u
  );
  swap({
    mounted: first,
    next
  });
  assert.equal(gauges.at(-1)?.level, 9);
});
