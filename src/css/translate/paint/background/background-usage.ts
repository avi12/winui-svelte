import { BACKGROUND_MEMBERS, isContentClip, lowerBackground } from "./background-group.ts";
import { isPlainGradient, STAND_IN_IMAGE } from "./background-image.ts";
import { BackgroundLonghand, writtenImages } from "#src/css/parse/background/background-layers.js";
import { PaintTarget } from "#src/css/parse/gradient/targets.js";
import { Reader } from "#src/css/parse/syntax/reader.js";
import type { LowerOptions } from "#src/css/parse/syntax/reader.js";
import { OUTPUT_WRITE } from "#src/css/translate/engine/property-kit.js";
import type { Rule } from "#src/css/translate/types.js";

// What of the background groups a sheet needs, told by its rules one at a time.

const { IMAGE, REPEAT, CLIP } = BackgroundLonghand;
const NONE = "none";

// What a rule lowers to on its own, with an image of a file where it lays out another rule's.
function loweredAlone(rule: Rule) {
  const own = new Map(rule.declarations.map(declaration => [declaration.property, declaration]));
  const [first] = rule.declarations;
  const isComplete = first === undefined || own.has(IMAGE);
  const standIn = isComplete ? [] : [[IMAGE, STAND_IN_IMAGE], [REPEAT, own.get(REPEAT)?.value ?? "no-repeat"]].map(([property = "", value = ""]) => [property, {
    ...first,
    property,
    value
  }] as const);
  const computed = new Map([...own, ...standIn]);
  const options: LowerOptions = {
    elementType: rule.elementType,
    resolveVariable: ({ name }) => ({
      isFound: true,
      key: name
    }),
    hasStyle: () => false,
    report() {}
  };
  return lowerBackground({
    input: {
      options,
      computed,
      readers: new Map(),
      reading: member => new Reader(computed.get(member) ?? {
        property: member,
        value: "",
        isImportant: false,
        at: {
          line: 1,
          column: 1
        }
      }, options)
    },
    files: undefined
  });
}

/** Whether a rule uses more of `background` than one plain gradient or a color. */
export function usesBackground({ declarations }: Rule) {
  const computed = new Map(declarations.map(declaration => [declaration.property, declaration]));
  const hasImage = writtenImages(computed.get(IMAGE)?.value ?? NONE).length > 0;
  const hasLayout = BACKGROUND_MEMBERS.some(longhand => longhand !== IMAGE && longhand !== CLIP && computed.has(longhand));
  // A directive (`style:background-image={cover}`) says no value here: it may name a file
  const isUnknown = computed.get(IMAGE)?.value === "";
  return hasLayout || isUnknown || (hasImage && !isPlainGradient(computed)) || isContentClip(computed);
}

/** Whether a rule can have a background that is painted in layers, on its own or with the image of another rule. */
export function usesBackgroundLayers(rule: Rule) {
  return usesBackground(rule) && loweredAlone(rule).some(output => output.kind === OUTPUT_WRITE && output.target === PaintTarget.LAYERS);
}
