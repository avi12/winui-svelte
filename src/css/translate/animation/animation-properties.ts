import { type GroupInput, type Output, OUTPUT_WRITE, type PropertyGroup } from "#src/css/translate/engine/property-kit.js";
import { listOf, specOf } from "#src/css/translate/animation/declared/animation-items.js";
import { ANIMATION, ANIMATION_MEMBERS, type AnimationPlan, COMPOSITION, expandAnimation, expandRange, NAME, NONE, RANGE, resolved, TIMELINE_MEMBERS } from "#src/css/translate/animation/declared/animation-members.js";
import { isLinking, LINKED_TARGET, linkOf, timelineItem } from "#src/css/translate/animation/declared/animation-link.js";
import { TimelineKind } from "#src/css/parse/conditions/scroll-timeline.js";
import { writeLinked } from "#src/css/translate/scroll/scroll-link.js";
import { DEFAULT_ORIGIN, pivotRenderTransform, RENDER_ORIGIN_TARGET } from "#src/css/translate/transform/transform-origin.js";
import { startAnimations } from "./animation-start.ts";
import { restingTransform } from "#src/css/translate/animation/declared/composed-tracks.js";
import { motionPathModule } from "#src/css/translate/transform/motion-provider.js";
import { OFFSET_DISTANCE } from "#src/css/translate/animation/tracks/track-values.js";
import { Reader } from "#src/css/parse/syntax/reader.js";
import { refusesRenderTransform } from "#src/css/translate/transform/solid-provider.js";
import { parseTransformOrigin } from "#src/css/translate/transform/transform-origin-properties.js";

export { ANIMATION_MEMBERS, COMPOSITION, TIMELINE_MEMBERS } from "#src/css/translate/animation/declared/animation-members.js";

const ANIMATION_TARGET = "animation";
const TRANSFORM_ORIGIN = "transform-origin";

// The animations the declarations resolve to, by what drives them; an item with a fault is dropped.
function specsOf(input: GroupInput) {
  const items = listOf(input.computed.get(NAME)).map((name, i) => ({
    name,
    i,
    timeline: timelineItem({
      input,
      i
    })
  }));
  const specs = items.flatMap(({ name, i, timeline }) => timeline?.kind === TimelineKind.AUTO ? [specOf({
    input,
    i,
    name
  })] : []);
  const links = items.flatMap(({ name, i, timeline }) => isLinking(timeline) ? [linkOf({
    input,
    i,
    name,
    timeline
  })] : []);
  return {
    specs: specs.filter(spec => spec !== null),
    links: links.filter(link => link !== null)
  };
}

// What the element's own transforms set that an animated one cannot stand beside, or null.
function transformConflict(input: GroupInput) {
  const property = ["scale", "rotate"].find(member => {
    const value = input.computed.get(member)?.value.trim().toLowerCase();
    return value !== undefined && value !== NONE;
  });
  return property ?? (refusesRenderTransform(input) ? "a 3D transform or a perspective" : null);
}

// Where the element's transforms pivot: the origin group leaves it to this one where nothing else needs it.
function originOf({ computed, options }: GroupInput) {
  const declaration = computed.get(TRANSFORM_ORIGIN);
  const isWritten = declaration !== undefined;
  return isWritten ? parseTransformOrigin(new Reader(declaration, options)) ?? DEFAULT_ORIGIN : DEFAULT_ORIGIN;
}

function pivotOf({ input, path, isMoving }: {
  input: GroupInput;
  path: string | null;
  isMoving: boolean;
}) {
  const isAlongPath = path !== null;
  if (isAlongPath) {
    return motionPathModule()?.anchorOf(path) ?? DEFAULT_ORIGIN;
  }

  return isMoving ? originOf(input) : DEFAULT_ORIGIN;
}

// Why an animated `offset-distance` cannot run, or null.
function pathFault({ path, isMoving }: {
  path: string | null;
  isMoving: boolean;
}) {
  const isPathless = path === null;
  if (isPathless) {
    return "offset-distance moves an element along its offset-path; give the element one";
  }

  return isMoving ? "offset-distance and a transform cannot be animated on one element (both are its RenderTransform); animate the transform on an element inside it" : null;
}

function animation(input: GroupInput) {
  const { specs, links } = specsOf(input);
  const linkWrite = links.length === 0 ? [] : [{
    kind: OUTPUT_WRITE,
    target: LINKED_TARGET,
    value: writeLinked(links)
  } as const];
  const isIdle = specs.length === 0;
  if (isIdle) {
    return linkWrite;
  }

  const hasTransform = specs.some(spec => spec.tracks.some(track => track.isTransform));
  const hasSolid = specs.some(spec => spec.tracks.some(track => track.isSolid === true));
  const isAlongPath = specs.some(spec => spec.tracks.some(track => track.target === OFFSET_DISTANCE));
  const path = isAlongPath ? motionPathModule()?.pathOf(input) ?? null : null;
  const fault = isAlongPath ? pathFault({
    path,
    isMoving: hasTransform || hasSolid
  }) : null;
  const isPathRefused = fault !== null;
  if (isPathRefused) {
    input.reading(NAME).error(fault);
    return [];
  }

  const conflict = hasTransform || hasSolid || isAlongPath ? transformConflict(input) : null;
  const isConflicting = conflict !== null;
  if (isConflicting) {
    input.reading(NAME).error(`${conflict} cannot be combined with an animated transform (WinUI refuses CenterPoint, Scale, Rotation and TransformMatrix on an element whose RenderTransform or Transform3D is in use); put the one on an element around the other`);
    return [];
  }

  const plan: AnimationPlan = {
    specs,
    resting: hasTransform || hasSolid ? [...restingTransform(input)] : [],
    origin: pivotOf({
      input,
      path,
      isMoving: hasTransform || hasSolid
    }),
    path
  };
  const value = JSON.stringify(plan);
  resolved.set(value, plan);
  const pivot = hasTransform || path !== null ? [{
    kind: OUTPUT_WRITE,
    target: RENDER_ORIGIN_TARGET,
    value: plan.origin
  } as const] : [];
  return [
    {
      kind: OUTPUT_WRITE,
      target: ANIMATION_TARGET,
      value
    } as const,
    ...pivot,
    ...linkWrite
  ] satisfies Output[];
}

/**
 * The property group of `animation` and its longhands, with `@keyframes`
 * (which a sheet holds as data). An animation runs on a Storyboard begun when
 * the rule applies and stopped when it stops applying. Apart from the built-in
 * groups, as the gradients are: a sheet that uses one registers them.
 */
export function animationGroups() {
  return [{
    members: [...ANIMATION_MEMBERS, COMPOSITION, ...TIMELINE_MEMBERS],
    lower: animation,
    shorthands: new Map([[ANIMATION, expandAnimation], [RANGE, expandRange]]),
    writes: {
      [ANIMATION_TARGET]: startAnimations,
      [RENDER_ORIGIN_TARGET]: pivotRenderTransform
    }
  }] satisfies PropertyGroup[];
}
