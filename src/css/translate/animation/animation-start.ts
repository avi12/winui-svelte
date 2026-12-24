import { type AnimationSpec, storyboardXaml } from "./animation-xaml.ts";
import type { Track } from "./animation-tracks.ts";
import { type AnimationPlan, resolved } from "#src/css/translate/animation/declared/animation-members.js";
import { solidTargetName } from "#src/css/translate/animation/tracks/transform-values.js";
import type { Amount } from "#src/css/translate/animation/tracks/transform-values.js";
import type { WriteContext } from "#src/css/translate/engine/property-kit.js";
import type { ElementSize } from "#src/css/translate/transform/transform-origin.js";
import { motionPathModule } from "#src/css/translate/transform/motion-provider.js";
import { resolveTransformOrigin } from "#src/css/translate/transform/transform-origin.js";

// Begins an element's animations. Most begin at once; a percentage in a
// keyframe is of the element's size and a 3D transform turns about a point of
// it, so those wait until the element has one.

const TRANSFORM_3D = "Transform3D";
const RENDER_TRANSFORM = "renderTransform";
const HORIZONTAL = "TranslateX";
const NO_SIZE: ElementSize = {
  width: 0,
  height: 0
};

function isShared(track: Track) {
  return track.frames.some(frame => frame.share !== undefined);
}

function hasSolid({ specs }: AnimationPlan) {
  return specs.some(spec => spec.tracks.some(track => track.isSolid === true));
}

/** Whether an animation waits for the element's size. */
function isMeasured(plan: AnimationPlan) {
  return plan.path !== null || hasSolid(plan) || plan.specs.some(spec => spec.tracks.some(isShared)) || plan.resting.some(([, { share }]) => share !== 0);
}

function resolvedAmount({ name, amount: { value, share }, size }: {
  name: string;
  amount: Amount;
  size: ElementSize;
}) {
  return value + share * (name.includes(HORIZONTAL) ? size.width : size.height);
}

function resolvedTrack({ track, size }: {
  track: Track;
  size: ElementSize;
}) {
  return {
    ...track,
    frames: track.frames.map(({ share, ...frame }) => ({
      ...frame,
      value: share === undefined ? frame.value : resolvedAmount({
        name: track.target,
        amount: {
          value: Number(frame.value),
          share
        },
        size
      })
    }))
  } satisfies Track;
}

/** The animation with every percentage as px of an element of this size. */
function resolvedSpec({ spec, size }: {
  spec: AnimationSpec;
  size: ElementSize;
}) {
  return {
    ...spec,
    tracks: spec.tracks.map(track => resolvedTrack({
      track,
      size
    }))
  } satisfies AnimationSpec;
}

// The CompositeTransform3D the 3D tracks animate: at rest it is what the element's `transform` says, which has the
// RenderTransform the animation leaves aside.
function giveTransform3D({ context: { native, control }, plan, size }: {
  context: WriteContext;
  plan: AnimationPlan;
  size: ElementSize;
}) {
  const center = resolveTransformOrigin({
    value: plan.origin,
    ...size
  }).absolute;
  const own = plan.resting.flatMap(([name, amount]) => {
    const solid = solidTargetName(name);
    return solid === null ? [] : [`${solid.name}="${solid.sign * resolvedAmount({
      name,
      amount,
      size
    })}"`];
  });
  const previous = native.read({
    control,
    property: RENDER_TRANSFORM
  });
  const isTransformed = plan.resting.length > 0;
  if (isTransformed) {
    native.assign(control, { [RENDER_TRANSFORM]: null });
  }

  const takeOff = native.setTransition({
    control,
    property: TRANSFORM_3D,
    xaml: `<CompositeTransform3D CenterX="${center.x}" CenterY="${center.y}" CenterZ="${center.z}" ${own.join(" ")}/>`
  });
  return () => {
    takeOff();

    if (isTransformed) {
      native.assign(control, { [RENDER_TRANSFORM]: previous });
    }
  };
}

// The CompositeTransform the 2D tracks animate is at rest what the element's `transform` says, not at nothing.
function restTransform({ context: { native, control }, plan, size }: {
  context: WriteContext;
  plan: AnimationPlan;
  size: ElementSize;
}) {
  const transform = native.read({
    control,
    property: RENDER_TRANSFORM
  });
  const isTransformed = plan.resting.length > 0 && typeof transform === "object" && transform !== null;
  if (isTransformed) {
    native.assign(
      transform, Object.fromEntries(
                   plan.resting.map(([name, amount]) => [`${name.charAt(0).toLowerCase()}${name.slice(1)}`, resolvedAmount({
        name,
        amount,
        size
      })])
                 )
    );
  }
}

// The plan with an `offset-distance` as what moves and turns the element along its path where the layout has it now.
function alongPath({ context, plan }: {
  context: WriteContext;
  plan: AnimationPlan;
}) {
  const { path } = plan;
  const module = motionPathModule();
  const isPathless = path === null || module === null;
  return isPathless ? plan : {
    ...plan,
    specs: plan.specs.map(spec => ({
      ...spec,
      tracks: module.tracksAlong({
        context,
        path,
        tracks: spec.tracks,
        easing: spec.easing,
        durationMs: spec.durationMs
      })
    } satisfies AnimationSpec)),
    resting: module.restingAlong({
      context,
      path
    }).map(([name, value]) => [name, {
      value,
      share: 0
    }] as const)
  } satisfies AnimationPlan;
}

function begin({ context, plan: written, size }: {
  context: WriteContext;
  plan: AnimationPlan;
  size: ElementSize;
}) {
  const { native, control } = context;
  const plan = alongPath({
    context,
    plan: written
  });
  const specs = plan.specs.map(spec => resolvedSpec({
    spec,
    size
  }));
  const isSolid = hasSolid(plan);
  const takeOff = isSolid ? giveTransform3D({
    context,
    plan,
    size
  }) : null;
  const hasTransform = specs.some(spec => spec.tracks.some(track => track.isTransform));
  const stop = native.animate({
    control,
    storyboards: specs.map(spec => ({
      xaml: storyboardXaml(spec),
      isPaused: spec.isPaused
    })),
    hasTransform,
    brushes: specs.flatMap(spec => spec.tracks.flatMap(track => {
      const [first] = track.frames;
      const { brush } = track;
      const isBrushed = brush !== null && first !== undefined;
      return isBrushed ? [{
        property: brush,
        color: String(first.value)
      }] : [];
    }))
  });
  if (hasTransform) {
    restTransform({
      context,
      plan,
      size
    });
  }

  return () => {
    stop();
    takeOff?.();
  };
}

// Begins once the element is loaded and has a size, and again at a new size
// while an animation repeats for ever (one that ends is not played twice).
function startMeasured({ context, plan }: {
  context: WriteContext;
  plan: AnimationPlan;
}) {
  const { native, control } = context;
  const isEndless = plan.specs.some(spec => spec.iterations === null);
  let stop: (() => void) | null = null;
  let begun = "";

  function read(property: string) {
    return native.read({
      control,
      property
    });
  }

  function start() {
    const size = {
      width: Number(read("actualWidth") ?? 0),
      height: Number(read("actualHeight") ?? 0)
    } satisfies ElementSize;
    const isReady = read("isLoaded") === true && size.width + size.height > 0;
    const text = JSON.stringify(size);
    const isKept = begun === text || (begun !== "" && !isEndless);
    if (!isReady || isKept) {
      return;
    }

    stop?.();
    begun = text;
    stop = begin({
      context,
      plan,
      size
    });
  }

  start();
  const unsubscribers = ["Loaded", "SizeChanged"].map(event => native.subscribe(control, event, start));
  return () => {
    for (const unsubscribe of unsubscribers) {
      unsubscribe?.();
    }

    stop?.();
  };
}

/** Begins the element's storyboards; returns what stops them and puts back what they replaced. */
export function startAnimations(context: WriteContext) {
  const plan = resolved.get(context.value);
  const isUnknown = plan === undefined;
  if (isUnknown) {
    return null;
  }

  return isMeasured(plan) ? startMeasured({
    context,
    plan
  }) : begin({
    context,
    plan,
    size: NO_SIZE
  });
}
