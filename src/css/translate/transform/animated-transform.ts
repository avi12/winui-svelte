import type { GroupInput } from "#src/css/translate/engine/property-kit.js";

const ANIMATION_NAME = "animation-name";
const TRANSFORMS: ReadonlySet<string> = new Set(["transform", "translate", "scale", "rotate"]);

/** The properties the key frames an element's animations name set, of those an app has read. */
export function animatedProperties({ computed, options }: GroupInput) {
  const names = (computed.get(ANIMATION_NAME)?.value ?? "").split(",").map(name => name.trim());
  return new Set(names.flatMap(name => (options.keyframes?.find(name)?.steps ?? []).flatMap(step => step.declarations.map(({ property }) => property))));
}

/** Whether an animation of the element drives its transform, for which it takes the RenderTransform. */
export function hasAnimatedTransform(input: GroupInput) {
  return animatedProperties(input).values().some(property => TRANSFORMS.has(property));
}
