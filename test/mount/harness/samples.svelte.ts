import type { Counts } from "#test/mount/mount-report.ts";
import * as bindings from "#src/components/generated/bindings.js";
import type { LevelMetadata } from "#src/components/generated/metadata.js";
import type { NativeValue } from "#src/winrt/native-value.js";
import { read } from "#src/renderer/host/values/reflect.js";
import { flushSync } from "svelte";
import { chainOf } from "#test/mount/harness/connectors.ts";
import type { Connect, Linked } from "#test/mount/harness/connectors.ts";

const ATTACHED_PREFIX = "set";

// WinUI refuses the composite transform properties (rotation, scale, …) on an
// element whose RenderTransform, its origin, Projection or Transform3D is in
// use, so the sweep, which writes back every default, leaves these out.
const renderTransformFamily = new Set(["renderTransform", "renderTransformOrigin", "projection", "transform3D"]);

// What WinUI refuses to be set on a control, which the sweep therefore leaves
// out: AnimatedVisualPlayer owns its visual, RichTextBlockOverflow takes its
// tab behaviour from its RichTextBlock, a WebView2 fails fast on being given
// its own manipulation mode, a brush drawn by the compositor takes
// no transform, and the layout reads its own default of no columns as invalid.
const compositeTransformFamily = ["centerPoint", "rotation", "rotationAxis", "scale", "transformMatrix"];

const compositionBrushTransforms = ["relativeTransform", "transform"];

const refusedByWinui = new Map<string, string[]>([
  ["AcrylicBrush", compositionBrushTransforms],
  ["RadialGradientBrush", compositionBrushTransforms],
  ["ColumnMajorUniformToLargestGridLayout", ["maxColumns"]],
  ["SvgImageSource", ["rasterizePixelHeight", "rasterizePixelWidth"]],
  ["WebView2", ["manipulationMode"]],
  ["AnimatedVisualPlayer", compositeTransformFamily],
  ["RichTextBlockOverflow", ["isTabStop", "tabIndex"]]
]);

// What a control would be given for each key: the value it has now (null
// ones are left out, as they have nothing to write back).
export interface Sample {
  props: Record<string, NativeValue>;
  state: Record<string, NativeValue>;
  counts: Counts;
}

export function emptySample() {
  const sample: Sample = {
    props: {},
    state: {},
    counts: {
      properties: 0,
      events: 0,
      attached: 0,
      bindables: 0
    }
  };
  return sample;
}

export function attachedValue({ owner, setter, control }: {
  owner: string;
  setter: string;
  control: object;
}) {
  const getter = `get${setter.slice(ATTACHED_PREFIX.length)}`;
  const holder = read(bindings, owner);
  const method = read(holder, getter);
  return typeof method === "function" ? method.apply(holder, [control]) : undefined;
}

interface SampleSource {
  sample: Sample;
  level: LevelMetadata;
  control: object;
  isWanted: (key: string) => boolean;
}

function samplePropertiesOf({ sample, name, level, control, isWanted }: SampleSource & { name: string }) {
  for (const key of level.properties) {
    const value = read(control, key);
    const isBindable = level.bindables.includes(key);
    const isWritable = !renderTransformFamily.has(key) && !refusedByWinui.get(name)?.includes(key);
    const hasValue = value !== undefined && value !== null && isWanted(key) && isWritable;
    const isBoundValue = hasValue && isBindable;
    if (isBoundValue) {
      sample.state[key] = value;
      sample.counts.bindables++;
    } else if (hasValue) {
      sample.props[key] = value;
      sample.counts.properties++;
    }
  }
}

function sampleAttachedOf({ sample, level, control, isWanted }: SampleSource) {
  for (const [key, [owner, setter]] of Object.entries(level.attached).filter(([key]) => isWanted(key))) {
    const value = attachedValue({
      owner,
      setter,
      control
    });
    const isPresent = value !== undefined && value !== null;
    if (isPresent) {
      sample.props[key] = value;
      sample.counts.attached++;
    }
  }
}

export function sampleOf({ name, control, only }: {
  name: string;
  control: object;
  only: ReadonlySet<string> | null;
}) {
  const sample = emptySample();
  function isWanted(key: string) {
    const isEverything = only === null;
    return isEverything || only.has(key);
  }

  for (const level of chainOf(name)) {
    samplePropertiesOf({
      sample,
      name,
      level,
      control,
      isWanted
    });
    for (const key of level.events.filter(isWanted)) {
      sample.props[key] = () => undefined;
      sample.counts.events++;
    }

    sampleAttachedOf({
      sample,
      level,
      control,
      isWanted
    });
  }

  return sample;
}

// The props the component gets, and the bindables as getters and setters over
// state the test holds, as the component's own destructuring would.
export function boundOver({ state, name }: {
  state: Record<string, NativeValue>;
  name: string;
}) {
  const bound: Record<string, NativeValue> = {};
  for (const level of chainOf(name)) {
    for (const key of [...level.bindables, ...level.observed]) {
      Object.defineProperty(bound, key, {
        get: () => state[key],
        set(value) {
          state[key] = value;
        },
        enumerable: true
      });
    }
  }

  return bound;
}

function unlinkNothing() {}

interface Opening {
  connect: Connect;
  control: object;
  props: object;
  bound: object;
}

// Links the control inside an effect root, as the component's attachment
// would; what it returns ends the root and the subscriptions.
export function open({ connect, control, props, bound }: Opening) {
  let unlink: Linked = unlinkNothing;
  const stop = $effect.root(() => {
    unlink = connect(control, props, bound);
  });
  return () => {
    stop();
    unlink();
  };
}

export function link({ connect, name, control, sample }: {
  connect: Connect;
  name: string;
  control: object;
  sample: Sample;
}) {
  const close = open({
    connect,
    control,
    props: sample.props,
    bound: boundOver({
      state: sample.state,
      name
    })
  });
  try {
    flushSync();
  } finally {
    close();
  }
}
