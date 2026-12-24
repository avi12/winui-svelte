import { type GroupInput, OUTPUT_WRITE, type PropertyGroup } from "#src/css/translate/engine/property-kit.js";
import { XAML_NAMESPACES } from "#src/css/translate/engine/cascade.js";
import { parseColor } from "#src/css/parse/color/colors.js";

// `scrollbar-color: <thumb> <track>`: the brushes WinUI's scroll bar template
// looks up, given to the element's own resources, where the bars inside it find
// them first. High contrast keeps the system's, as forced colors do in CSS.

const SCROLLBAR_COLOR = "scrollbar-color";
const AUTO = "auto";
const COLOR_COUNT = 2;
const THUMB_KEYS = [
  "ScrollBarPanningThumbBackground",
  "ScrollBarThumbBackground",
  "ScrollBarThumbFill",
  "ScrollBarThumbFillPointerOver",
  "ScrollBarThumbFillPressed"
];
const TRACK_KEYS = ["ScrollBarTrackFill", "ScrollBarTrackFillPointerOver", "ScrollBarTrackStroke", "ScrollBarTrackStrokePointerOver"];
const THEMES = ["Light", "Dark"];

/** The member of this group. */
export const SCROLLBAR_COLOR_MEMBERS = [SCROLLBAR_COLOR];

function brushes({ keys, color }: {
  keys: readonly string[];
  color: string;
}) {
  return keys.map(key => `<SolidColorBrush x:Key="${key}" Color="${color}"/>`).join("");
}

function dictionaryXaml({ thumb, track }: {
  thumb: string;
  track: string;
}) {
  const content = brushes({
    keys: THUMB_KEYS,
    color: thumb
  }) + brushes({
    keys: TRACK_KEYS,
    color: track
  });
  const themes = THEMES.map(theme => `<ResourceDictionary x:Key="${theme}">${content}</ResourceDictionary>`);
  return `<ResourceDictionary ${XAML_NAMESPACES}><ResourceDictionary.ThemeDictionaries>${themes.join("")}</ResourceDictionary.ThemeDictionaries></ResourceDictionary>`;
}

function lower(input: GroupInput) {
  const reader = input.reading(SCROLLBAR_COLOR);
  const { words } = reader;
  const isAuto = words.length === 1 && words[0]?.toLowerCase() === AUTO;
  if (isAuto) {
    return [];
  }

  const [thumb, track] = words.map(parseColor);
  const isReadable = words.length === COLOR_COUNT && typeof thumb === "string" && typeof track === "string";
  if (!isReadable) {
    reader.expected("auto, or the colors of the thumb and of the track, written out (hex, rgb(), a name)");
    return [];
  }

  return [{
    kind: OUTPUT_WRITE,
    target: SCROLLBAR_COLOR,
    value: dictionaryXaml({
      thumb,
      track
    })
  } as const];
}

/** The group of `scrollbar-color`. */
export function scrollbarColorGroups() {
  return [{
    members: SCROLLBAR_COLOR_MEMBERS,
    lower,
    writes: {
      [SCROLLBAR_COLOR]: ({ native, control, value }) => native.mergeIntoControl(control, native.loadDictionary(value))
    }
  }] satisfies PropertyGroup[];
}
