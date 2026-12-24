import type { Declaration, Rule } from "#src/css/translate/types.js";
import { withQuery } from "#src/css/parse/conditions/media-compose.js";
import { conditionsIn } from "#src/css/parse/conditions/media.js";
import { MOTION_ALWAYS_CLASS } from "#src/motion.js";

const REDUCED_MOTION = "(prefers-reduced-motion: reduce)";
const HALF_STEP = 0.5;

const TRANSITION = "transition";
const ANIMATION = "animation";

function isMotion(property: string) {
  return property.startsWith(TRANSITION) || property.startsWith(ANIMATION);
}

function stopping(source: Declaration) {
  return {
    ...source,
    property: source.property.startsWith(TRANSITION) ? "transition-property" : "animation-name",
    value: "none"
  } satisfies Declaration;
}

/**
 * Follows each rule that transitions or animates with a copy that turns both
 * off under `prefers-reduced-motion: reduce`, so the OS setting is honoured
 * with no work from the author: the copy sits right after its rule (it wins
 * over it, and a later rule of the author's wins over it), skips an element
 * that has the `winui-motion-always` class, and is the same
 * `@media` rule the author could have written by hand.
 *
 * @param rules - The rules of a sheet, in place: the copies are added to it.
 */
export function addReducedMotionRules(rules: Rule[]) {
  const added: Rule[] = [];
  for (const rule of rules) {
    const motion = rule.declarations.filter(declaration => isMotion(declaration.property));
    const isUnanimated = motion.length === 0 || rule.startingStyle === true;
    const isHandled = rule.media !== undefined && conditionsIn(rule.media).some(({ query }) => query?.includes("prefers-reduced-motion") === true);
    const isSkipped = isUnanimated || isHandled;
    if (isSkipped) {
      continue;
    }

    const stops = new Map(motion.map(declaration => [stopping(declaration).property, stopping(declaration)]));
    added.push({
      elementType: rule.elementType,
      classes: rule.classes,
      notClasses: [...rule.notClasses ?? [], MOTION_ALWAYS_CLASS],
      ...rule.layer === undefined ? {} : { layer: rule.layer },
      state: rule.state,
      ...rule.moreStates === undefined ? {} : { moreStates: rule.moreStates },
      ...rule.notStates === undefined ? {} : { notStates: rule.notStates },
      specificity: rule.specificity,
      order: rule.order + HALF_STEP,
      declarations: [...stops.values()],
      media: withQuery({
        media: rule.media,
        query: REDUCED_MOTION
      }),
      resourcesXaml: null
    });
  }

  rules.push(...added);
}
