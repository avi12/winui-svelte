import { rotation, scaling, translation } from "#src/css/translate/animation/motion-properties.js";
import { multiple, OUTPUT_CONTENT, OUTPUT_WRITE } from "#src/css/translate/engine/property-kit.js";
import type { PropertyGroup } from "#src/css/translate/engine/property-kit.js";
import { defaultOriginProperty, transformOriginProperty } from "./transform-origin-properties.ts";
import { DEFAULT_ORIGIN, ORIGIN_TARGET, RENDER_ORIGIN_TARGET } from "./transform-origin.ts";
import { transitionProperty } from "#src/css/translate/animation/transition-properties.js";
import { implicitSetters, isTransformTransitioned } from "./implicit-transform.ts";
import { parseFunction, transformXaml } from "./transform-functions.ts";
import { unlessSolid } from "./solid-provider.ts";
import { splitWords } from "#src/css/parse/math/values.js";

const MEMBER = "transform";

/**
 * `transform`: a list of translate, scale, rotate, skew and matrix functions,
 * set as the RenderTransform. It pivots about `transform-origin` like `scale`
 * and `rotate` do. WinUI's implicit transitions animate Translation, Scale and
 * Rotation and not a RenderTransform, so a list a transition animates is set as
 * those where it can be.
 */
function transformProperty() {
  return {
    members: [MEMBER],
    lower(input) {
      const reader = input.reading(MEMBER);
      const words = splitWords(reader.declaration.value);
      const isNone = words.length === 1 && words[0]?.toLowerCase() === "none";
      if (isNone) {
        return [];
      }

      const parsed = words.map(word => parseFunction({
        word,
        reader
      }));
      const transforms = parsed.filter(xaml => xaml !== null);
      const hasFailed = transforms.length < parsed.length;
      if (hasFailed) {
        return [];
      }

      const isAnimated = isTransformTransitioned(input);
      const implicit = isAnimated ? implicitSetters(words) : null;
      const isUnanimated = isAnimated && implicit === null;
      if (isUnanimated) {
        reader.warn("transition: transform animates only a list of translate, rotate and scale in that order; this one is a RenderTransform, which WinUI does not animate implicitly");
      }

      const isPivotWritten = ["transform-origin", "scale", "rotate"].some(member => input.computed.has(member));
      const pivot = isPivotWritten ? [] : [{
        kind: OUTPUT_WRITE,
        target: implicit === null ? RENDER_ORIGIN_TARGET : ORIGIN_TARGET,
        value: DEFAULT_ORIGIN
      } as const];
      return [
        ...implicit ?? [{
          kind: OUTPUT_CONTENT,
          property: "RenderTransform",
          xaml: transformXaml(transforms)
        } as const],
        ...pivot
      ];
    }
  } satisfies PropertyGroup;
}

/**
 * The property groups of `transform`, `translate`, `scale`, `rotate`, `transform-origin` and `transition`.
 * Apart from the built-in groups, as the gradients are: a sheet that uses one
 * registers them (`registerPropertyGroups`), so a window with none carries no
 * parser for them.
 */
export function transformGroups() {
  const plain = [
    multiple({
      member: "translate",
      parse: translation
    }),
    multiple({
      member: "scale",
      parse: scaling
    }),
    multiple({
      member: "rotate",
      parse: rotation
    }),
    transformProperty(),
    transformOriginProperty(),
    defaultOriginProperty()
  ];
  return [...plain.map(unlessSolid), transitionProperty()];
}
