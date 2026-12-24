import type { Block } from "#src/css/parse/syntax/parser.js";
import { BlockKind } from "#src/css/parse/syntax/parser.js";
import type { Declaration } from "#src/css/translate/types.js";

const POSITION_TRY = "position-try";

/**
 * Takes the `@position-try` rules out of a sheet's blocks: each is a list of
 * declarations with a name, which a `position-try-fallbacks` says again where
 * it is used. The last one of a name wins, as in CSS.
 */
export function takePositionTries(blocks: readonly Block[]) {
  const tries = new Map<string, readonly Declaration[]>();
  const rest: Block[] = [];
  for (const block of blocks) {
    const isTry = block.kind === BlockKind.AT_RULE && block.name === POSITION_TRY;
    if (isTry) {
      const declarations = (block.children ?? []).flatMap(child => child.kind === BlockKind.RULE ? child.declarations : []);
      tries.set(block.prelude.trim(), declarations);
    } else {
      rest.push(block);
    }
  }

  return {
    blocks: rest,
    tries
  };
}
