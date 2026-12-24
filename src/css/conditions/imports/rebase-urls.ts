import type { Block } from "#src/css/parse/syntax/parser.js";
import { BlockKind } from "#src/css/parse/syntax/parser.js";

// A file named inside an imported stylesheet is relative to that stylesheet,
// and the rules end up in the importing one: the paths are written over.

const URL_CALL = /(?<![\w-])url\(\s*(?<quote>["']?)(?<address>[^"')]+)\k<quote>\s*\)/giu;
const NOT_RELATIVE = /^(?:[a-z][a-z\d+.-]*:|\/|#)/iu;
const HERE = /^\.\//u;

function rebased({ value, base }: {
  value: string;
  base: string;
}) {
  return value.replaceAll(URL_CALL, (call, _, address: string) => {
    const isKept = NOT_RELATIVE.test(address);
    return isKept ? call : `url("${base}${address.trim().replace(HERE, "")}")`;
  });
}

/**
 * Writes each relative `url()` of the blocks relative to the stylesheet that
 * imports them, in place; the blocks of an `@import` among them are another
 * stylesheet's, and are left alone.
 *
 * @param options - The blocks, and the way from the importing stylesheet's folder to theirs (`./styles/`).
 */
export function rebaseUrls({ blocks, base }: {
  blocks: readonly Block[];
  base: string;
}) {
  const pending = [...blocks];
  for (const block of pending) {
    const isRule = block.kind === BlockKind.RULE;
    for (const declaration of isRule ? block.declarations : []) {
      declaration.value = rebased({
        value: declaration.value,
        base
      });
    }

    const isImport = !isRule && block.name === "import";
    const inside = isRule ? [...block.nested, ...block.nestedAtRules] : block.children ?? [];
    pending.push(...isImport ? [] : inside);
  }
}
