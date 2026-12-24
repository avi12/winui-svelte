import type { ExpansionInput } from "#src/css/translate/engine/property-kit.js";
import { longhand } from "#src/css/translate/shorthand/shorthands.js";
import { NORMAL } from "#src/css/translate/text/text-properties.js";

/** The property that says whether lines wrap; `white-space` and `text-wrap-mode` set it too. */
export const TEXT_WRAP = "text-wrap";

const WRAP = "wrap";
const NO_WRAP = "nowrap";

// What each word of `white-space` and `text-wrap` says of wrapping; WinUI keeps
// the spaces and line breaks of a `text`, and fills each line before the next.
const WHITE_SPACE_WORDS: ReadonlyMap<string, string> = new Map([
  [NORMAL, WRAP],
  ["pre", NO_WRAP],
  ["pre-wrap", WRAP],
  ["collapse", ""],
  ["preserve", ""],
  [WRAP, WRAP],
  [NO_WRAP, NO_WRAP],
  ["none", ""]
]);
const TEXT_WRAP_WORDS: ReadonlyMap<string, string> = new Map([
  [WRAP, WRAP],
  [NO_WRAP, NO_WRAP],
  ["auto", ""],
  ["stable", ""]
]);

// The one mode the words name; undefined when a word is not in the table or two name different ones.
function modeOf({ words, table }: {
  words: readonly string[];
  table: ReadonlyMap<string, string>;
}) {
  const modes = words.map(word => table.get(word.toLowerCase()));
  const named = modes.filter(mode => mode !== "");
  const [mode = WRAP] = named;
  const isReadable = words.length > 0 && !modes.includes(undefined) && named.length <= 1;
  return isReadable ? mode : undefined;
}

function wrapExpansion(table: ReadonlyMap<string, string>) {
  return ({ declaration, reader }: ExpansionInput) => {
    const mode = modeOf({
      words: reader.words,
      table
    });
    // A value the table lacks stays as it is written: the property's own keywords refuse it.
    return mode === undefined ? [declaration] : [longhand({
      declaration,
      property: TEXT_WRAP,
      value: mode
    })];
  };
}

/** `white-space`: whether its lines wrap, as `text-wrap`, so the later of the two wins as in CSS. */
export const expandWhiteSpace = wrapExpansion(WHITE_SPACE_WORDS);

/** `text-wrap` and `text-wrap-mode`: `wrap` or `nowrap`, with the `auto` or `stable` line breaking WinUI has. */
export const expandTextWrap = wrapExpansion(TEXT_WRAP_WORDS);
