import { BackgroundLonghand } from "#src/css/parse/background/background-layers.js";
import { positionOf } from "#src/css/parse/paint/clip/position.js";
import { splitCommas, splitWords } from "#src/css/parse/syntax/split.js";
import type { ExpansionInput } from "#src/css/translate/engine/property-kit.js";

const { POSITION_X, POSITION_Y } = BackgroundLonghand;
const LIST_SEPARATOR = ", ";
const CENTER = "center";
const SIDES: ReadonlySet<string> = new Set(["left", "right", "top", "bottom"]);
const THREE_WORDS = 3;

// `right 10px center` and `right bottom 10px`: a side without its distance is 0 from it.
function threeWords(words: readonly string[]) {
  const isThree = words.length === THREE_WORDS;
  if (!isThree) {
    return words;
  }

  const lower = words.map(word => word.toLowerCase());
  const isFirstOffset = !SIDES.has(lower[1] ?? "") && lower[1] !== CENTER;
  const [first, second] = isFirstOffset ? [lower.slice(0, 2), lower.slice(2)] : [lower.slice(0, 1), lower.slice(1)];
  const isFirstAcross = first[0] === "left" || first[0] === "right";
  // The middle has no side: half of the way from the start
  const middle = isFirstAcross ? ["top", "50%"] : ["left", "50%"];
  return [first, second].flatMap(part => {
    const isCenter = part[0] === CENTER;
    if (isCenter) {
      return middle;
    }

    return part.length === 1 ? [...part, "0px"] : part;
  });
}

/** `background-position` as its two longhands, one coordinate a layer. */
export function expandPosition({ declaration, reader }: ExpansionInput) {
  const places = splitCommas(declaration.value).map(text => positionOf(threeWords(splitWords(text))));
  const isUnreadable = places.includes(null);
  if (isUnreadable) {
    reader.expected("sides (left, top, center...), percentages or px, or sides each with its distance, such as right 10px bottom 20px");
    return [];
  }

  return ([POSITION_X, POSITION_Y] as const).map(property => ({
    ...declaration,
    property,
    value: places.map(place => {
      const { percent, pixels } = (property === POSITION_X ? place?.x : place?.y) ?? {
        percent: 0,
        pixels: 0
      };
      return pixels === 0 ? `${percent}%` : `calc(${percent}% + ${pixels}px)`;
    }).join(LIST_SEPARATOR)
  }));
}
