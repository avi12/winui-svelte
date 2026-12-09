import { type GroupInput, type Output, OUTPUT_WRITE, type PropertyGroup, type WriteContext } from "#src/css/translate/engine/property-kit.js";
import { listOf, specOf } from "#src/css/translate/animation/declared/animation-items.js";
import { ANIMATION, ANIMATION_MEMBERS, expandAnimation, expandRange, NAME, RANGE, resolved, TIMELINE_MEMBERS } from "#src/css/translate/animation/declared/animation-members.js";
import { isLinking, LINKED_TARGET, linkOf, timelineItem } from "#src/css/translate/animation/declared/animation-link.js";
import { TimelineKind } from "#src/css/parse/conditions/scroll-timeline.js";
import { writeLinked } from "#src/css/translate/scroll/scroll-link.js";
import { DEFAULT_ORIGIN, pivotRenderTransform, RENDER_ORIGIN_TARGET } from "#src/css/translate/transform/transform-origin.js";
import { storyboardXaml } from "./animation-xaml.ts";

export { ANIMATION_MEMBERS, TIMELINE_MEMBERS } from "#src/css/translate/animation/declared/animation-members.js";

const ANIMATION_TARGET = "animation";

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

  const value = JSON.stringify(specs);
  resolved.set(value, specs);
  const hasTransform = specs.some(spec => spec.tracks.some(track => track.isTransform));
  const conflict = ["transform-origin", "scale", "rotate"].find(member => input.computed.has(member));
  const isConflicting = hasTransform && conflict !== undefined;
  if (isConflicting) {
    input.reading(NAME).error(`${conflict} cannot be combined with an animated transform (WinUI refuses CenterPoint, Scale and Rotation on an element whose RenderTransform is in use)`);
    return [];
  }

  const pivot = hasTransform ? [{
    kind: OUTPUT_WRITE,
    target: RENDER_ORIGIN_TARGET,
    value: DEFAULT_ORIGIN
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

// Begins the element's storyboards and stops them (restoring what they replaced) when the write goes.
function startAnimations({ native, control, value }: WriteContext) {
  const specs = resolved.get(value) ?? [];
  return native.animate({
    control,
    storyboards: specs.map(spec => ({
      xaml: storyboardXaml(spec),
      isPaused: spec.isPaused
    })),
    hasTransform: specs.some(spec => spec.tracks.some(track => track.isTransform)),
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
}

/**
 * The property group of `animation` and its longhands, with `@keyframes`
 * (which a sheet holds as data). An animation runs on a Storyboard begun when
 * the rule applies and stopped when it stops applying. Apart from the built-in
 * groups, as the gradients are: a sheet that uses one registers them.
 */
export function animationGroups() {
  return [{
    members: [...ANIMATION_MEMBERS, ...TIMELINE_MEMBERS],
    lower: animation,
    shorthands: new Map([[ANIMATION, expandAnimation], [RANGE, expandRange]]),
    writes: {
      [ANIMATION_TARGET]: startAnimations,
      [RENDER_ORIGIN_TARGET]: pivotRenderTransform
    }
  }] satisfies PropertyGroup[];
}
