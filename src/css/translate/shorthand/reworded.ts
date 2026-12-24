import type { Expansion, ExpansionInput } from "#src/css/translate/engine/property-kit.js";
import { splitWords } from "#src/css/parse/math/values.js";
import { Reader } from "#src/css/parse/syntax/reader.js";

/**
 * An expansion that reads a value with each of its words in `words` said the
 * way the property table spells it (`thin` as `1px`); an empty string drops
 * the word.
 */
export function reworded({ words, expand }: {
  words: ReadonlyMap<string, string>;
  expand: Expansion;
}) {
  return ({ declaration, reader }: ExpansionInput) => {
    const value = splitWords(declaration.value)
      .map(word => words.get(word.toLowerCase()) ?? word)
      .filter(word => word !== "")
      .join(" ");
    const isUnchanged = value === declaration.value;
    if (isUnchanged) {
      return expand({
        declaration,
        reader
      });
    }

    const changed = {
      ...declaration,
      value
    };
    return expand({
      declaration: changed,
      reader: new Reader(changed, reader.options)
    });
  };
}
