import { isSyntaxNode } from "#src/vite/hot-swap/syntax.js";
import type { Plugin } from "vite";
import { flattenedImport, namedImports } from "./dynamic-imports.ts";
import { originsOf, programSchema } from "./origins.ts";
import type { Origins } from "./origins.ts";
import { flattenedStatement, sourceOf } from "./static-imports.ts";

/**
 * In `serve`, a named import from a package barrel loads the module that
 * declares the name, not every module the barrel re-exports. The window's
 * module runner awaits each import in turn, so `import { Button } from
 * "winui-svelte/components"` otherwise costs a round trip to the dev server
 * for each of the six hundred controls, used or not, and so does the
 * `mountControl` every window takes from `winui-svelte`, which exports them too.
 */
const BARREL_PLUGIN_NAME = "winui-svelte:barrel";
const BARRELS = new Set(["winui-svelte", "winui-svelte/components"]);
// Most modules name the package, and few of them a barrel of it
const BARREL_MENTION = /["']winui-svelte(?:\/components)?["']/u;
const SERVE_COMMAND = "serve";
const MODULE_EXTENSION = /[.](?:[cm]?[jt]s|svelte)$/u;
const QUERY_OR_HASH = /[?#].*$/u;

/** A stretch of a module that takes names from a barrel, and what says the same without it. */
interface BarrelUse {
  readonly start: number;
  readonly end: number;
  readonly barrel: string;
  readonly flattened: (origins: Origins) => string | null;
}

function barrelUses(program: unknown) {
  const uses: BarrelUse[] = [];
  for (const statement of programSchema.parse(program).body) {
    uses.push({
      start: statement.start,
      end: statement.end,
      barrel: sourceOf(statement) ?? "",
      flattened: origins => flattenedStatement({
        statement,
        origins
      })
    });
  }

  for (const { start, end, source, names } of isSyntaxNode(program) ? namedImports(program) : []) {
    uses.push({
      start,
      end,
      barrel: source,
      flattened: origins => flattenedImport({
        names,
        origins
      })
    });
  }

  // From the last to the first, so a replaced one moves none that is still to be
  return uses.filter(({ barrel }) => BARRELS.has(barrel)).sort((one, other) => other.start - one.start);
}

/**
 * The Vite plugin that does it, for the barrels the package names. Put last,
 * so it reads the JavaScript the other plugins made.
 */
export function barrelImports() {
  let isServing = false;
  const known = new Map<string, Origins>();
  return {
    name: BARREL_PLUGIN_NAME,
    enforce: "post",
    configResolved(config) {
      isServing = config.command === SERVE_COMMAND;
    },
    buildStart() {
      known.clear();
    },
    async transform(code, id) {
      const isCandidate = isServing && MODULE_EXTENSION.test(id.replace(QUERY_OR_HASH, "")) && BARREL_MENTION.test(code);
      if (!isCandidate) {
        return null;
      }

      let result = code;
      for (const { start, end, barrel, flattened } of barrelUses(this.parse(code))) {
        const resolved = await this.resolve(barrel, id, { skipSelf: true });
        const file = resolved?.id.replace(QUERY_OR_HASH, "");
        if (file === undefined) {
          continue;
        }

        const origins = originsOf({
          file,
          parse: source => this.parse(source),
          known
        });
        const text = flattened(origins);
        if (text === null) {
          continue;
        }

        const newlines = code.slice(start, end).replaceAll(/[^\n]/gu, "");
        result = `${result.slice(0, start)}${text}${newlines}${result.slice(end)}`;
      }

      return result === code ? null : {
        code: result,
        map: null
      };
    }
  } satisfies Plugin;
}
