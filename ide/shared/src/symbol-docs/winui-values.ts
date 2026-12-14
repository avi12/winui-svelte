import { z } from "zod";
import raw from "../../data/winui-ide-data.json" with { type: "json" };
import { discreteTable } from "../../../../src/css/translate/animation/discrete-properties.ts";
import { cursorShapes } from "winui-svelte-ide/completions/css-ide-data.ts";
import { INPUT_SYSTEM_CURSOR_SHAPES, learnApiUrl } from "winui-svelte-ide/symbol-docs/learn-links.ts";

// The sentence of what to write and the sentence of what WinUI shows are two paragraphs, in every doc that composes them
const PARAGRAPH_BREAK = "\n\n";

/** What a web value is called in WinUI 3: the enum, the member, and the Learn page that lists it. */
export interface WinuiValue {
  type: string;
  member: string;
  url: string;
  label: string;
}

type Entry = readonly [keyword: string, type: string, member: string];

const CURSOR_TYPE = "Microsoft.UI.Input.InputSystemCursorShape";
// The namespace of each WinUI enum a discrete CSS property sets (checked by the link audit: the page must exist and list the member)
const ENUM_TYPES: Readonly<Record<string, string>> = {
  TextAlignment: "Microsoft.UI.Xaml.TextAlignment",
  FontStyle: "Windows.UI.Text.FontStyle",
  TextWrapping: "Microsoft.UI.Xaml.TextWrapping",
  TextTrimming: "Microsoft.UI.Xaml.TextTrimming",
  Orientation: "Microsoft.UI.Xaml.Controls.Orientation",
  Visibility: "Microsoft.UI.Xaml.Visibility",
  Stretch: "Microsoft.UI.Xaml.Media.Stretch",
  ScrollBarVisibility: "Microsoft.UI.Xaml.Controls.ScrollBarVisibility",
  ElementTheme: "Microsoft.UI.Xaml.ElementTheme"
};
// RequestedTheme is the property; ElementTheme is its enum
const ENUM_NAME_OF_PROPERTY: Readonly<Record<string, string>> = { RequestedTheme: "ElementTheme" };

const enumsSchema = z.object({
 enums: z.array(
                                        z.object({
   name: z.string(),
   members: z.array(z.object({ name: z.string() })) 
})
                                      ) 
});

function membersByEnum() {
  const { enums } = enumsSchema.parse(raw);
  return new Map(enums.map(each => [each.name, new Set(each.members.map(member => member.name))]));
}

// One source per property that maps web keywords to WinUI enum members, each yielding [keyword, type, member]
function sources() {
  const members = membersByEnum();
  const map = new Map<string, Entry[]>();
  map.set("cursor", [...cursorShapes()].filter(([, shape]) => INPUT_SYSTEM_CURSOR_SHAPES.has(shape)).map(([word, shape]) => [word, CURSOR_TYPE, shape] as const));
  for (const { member, property, choices } of discreteTable()) {
    const enumName = ENUM_NAME_OF_PROPERTY[property] ?? property;
    const type = ENUM_TYPES[enumName];
    const listed = members.get(enumName);
    if (type === undefined || listed === undefined) {
      continue;
    }

    map.set(member, choices.filter(([, value]) => listed.has(value)).map(([word, value]) => [word, type, value] as const));
  }
  return map;
}

let table: Map<string, WinuiValue> | undefined;

function build() {
  const map = new Map<string, WinuiValue>();
  for (const [property, entries] of sources()) {
    for (const [word, type, member] of entries) {
      // Member pages do not exist (404): the enum page lists the member in its Fields table
      map.set(`${property}\0${word}`, {
         type,
         member,
         url: learnApiUrl({ type }),
         label: `WinUI: ${type.split(".").at(-1)}.${member}` 
      });
    }
  }
  return map;
}

/** Every web value that has a WinUI 3 name, as `[property, keyword, value]`, for the link audit. */
export function winuiValueEntries() {
  table ??= build();
  return [...table].map(([key, value]) => {
    const [property = "", keyword = ""] = key.split("\0");
    return [property, keyword, value] as const;
  });
}

/**
 * The WinUI 3 name of a web keyword, such as `cursor: move` -> `SizeAll` or `text-align: center` -> `Center`, with the
 * page that lists it.
 *
 * @example
 * winuiValueOf({ property: "cursor", value: "move" })?.member; // "SizeAll"
 */
export function winuiValueOf({ property, value }: { property: string; value: string }) {
  table ??= build();
  return table.get(`${property}\0${value}`);
}

/**
 * What to write and what it becomes, for a web keyword with a WinUI 3 name: the keyword (and any other keyword of the
 * property that maps to the same member), then the WinUI member it is shown as, which is not itself writable here.
 *
 * @example
 * winuiValueSentence({ property: "cursor", value: "move" });
 * // "Write `move` (or `all-scroll`).\n\nWinUI shows it as `InputSystemCursorShape.SizeAll`."
 */
export function winuiValueSentence({ property, value }: { property: string; value: string }) {
  const winui = winuiValueOf({
    property,
    value
  });
  if (winui === undefined) {
    return undefined;
  }

  const others = winuiValueEntries()
    .filter(([entryProperty, keyword, other]) => entryProperty === property && keyword !== value && other.member === winui.member)
    .map(([, keyword]) => `\`${keyword}\``);
  const alternatives = others.length === 0 ? "" : ` (or ${others.join(", ")})`;
  return `Write \`${value}\`${alternatives}.${PARAGRAPH_BREAK}WinUI shows it as \`${winui.type.split(".").at(-1)}.${winui.member}\`.`;
}
