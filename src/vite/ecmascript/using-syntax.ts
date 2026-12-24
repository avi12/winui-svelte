import { createRequire } from "node:module";
import { parse } from "svelte/compiler";

/**
 * `using` and `await using` for Svelte's compiler. Svelte asks acorn for
 * ECMAScript 2025 (`ecmaVersion: 16`), and acorn reads the two declarations
 * from 2026 on, though the rest of the compiler prints them correctly. The
 * parser is made to read them as it would for 2026, and nothing else about it
 * changes.
 *
 * Acorn's `Parser` is reached through a parse, not by its path: the compiler
 * Node's `require` gets (`svelte-check`, the Svelte language server) has acorn
 * bundled in it, and every package manager puts the other one's elsewhere.
 */
const USING_VERSION = 17;
const OPTIONS = "options";
const IS_USING = "isUsingKeyword";
const ACCEPTED = Symbol.for("winui-svelte.accepts-using");
const COMPILER = "svelte/compiler";
// The least source that makes the compiler start acorn
const PROBE = "<script></script>";

/** The one function of Svelte's compiler that is needed: any copy of the compiler has it. */
export interface SvelteCompiler {
  readonly parse: (source: string, options: { readonly modern: true }) => unknown;
}

interface AcornParser {
  readonly options: { ecmaVersion: number };
  [IS_USING]: (...flags: boolean[]) => boolean;
}

function isParser(value: object): value is AcornParser {
  return IS_USING in value && typeof value[IS_USING] === "function";
}

// Acorn's constructor sets `this.options`: a setter that every object inherits for the length of one
// synchronous parse is handed the parser, whichever copy of acorn made it
function parserOf({ parse: parseSource }: SvelteCompiler) {
  const root: { [OPTIONS]?: unknown } = Object.getPrototypeOf({});
  const isOccupied = OPTIONS in root || !Object.isExtensible(root);
  if (isOccupied) {
    return undefined;
  }

  const made: object[] = [];
  Object.defineProperty(root, OPTIONS, {
    configurable: true,
    set(this: object, value: unknown) {
      made.push(this);
      Object.defineProperty(this, OPTIONS, {
        value,
        writable: true,
        enumerable: true,
        configurable: true
      });
    }
  });
  try {
    parseSource(PROBE, { modern: true });
  } finally {
    delete root[OPTIONS];
  }

  return made.find(isParser);
}

function ownerOf(parser: AcornParser) {
  let owner: object | null = parser;
  while (owner !== null && !Object.hasOwn(owner, IS_USING)) {
    owner = Object.getPrototypeOf(owner);
  }

  return owner;
}

/**
 * Makes one copy of Svelte's compiler read `using` and `await using`, in a
 * component, a runes module and an expression of the markup. A second call
 * changes nothing, and neither does a call for a Svelte that reads them by
 * itself, or whose acorn is too old to know them: its own error then stands.
 *
 * @param compiler - The compiler, as `svelte/compiler` exports it.
 * @returns Whether the compiler reads them.
 */
export function acceptUsingIn(compiler: SvelteCompiler) {
  const parser = parserOf(compiler);
  const owner = parser === undefined ? null : ownerOf(parser);
  if (parser === undefined || owner === null) {
    return false;
  }

  const isUsing = parser[IS_USING];
  const isAccepted = ACCEPTED in isUsing;
  if (isAccepted) {
    return true;
  }

  const patch: Pick<AcornParser, typeof IS_USING> & ThisType<AcornParser> = {
    [IS_USING](...flags) {
      const { options } = this;
      const { ecmaVersion } = options;
      options.ecmaVersion = Math.max(ecmaVersion, USING_VERSION);
      try {
        return isUsing.apply(this, flags);
      } finally {
        options.ecmaVersion = ecmaVersion;
      }
    }
  };
  Object.defineProperty(patch[IS_USING], ACCEPTED, { value: true });
  Object.defineProperty(owner, IS_USING, {
    value: patch[IS_USING],
    writable: true,
    enumerable: true,
    configurable: true
  });
  return true;
}

let isBuildReady = false;

/**
 * Makes the compiler this package compiles and parses with read `using`:
 * called before each use of it, at the cost of one check after the first.
 */
export function acceptUsing() {
  if (isBuildReady) {
    return;
  }

  isBuildReady = true;
  acceptUsingIn({ parse });
}

let isEditorReady = false;

/**
 * The same for the compiler `svelte-check` and the Svelte language server
 * `require`, which is another file than the one an `import` gets. Those spell
 * every path with a lower-case drive letter, and Node keeps a module per
 * spelling, so both spellings are given the one that was made ready.
 */
export function acceptUsingInEditor() {
  if (isEditorReady) {
    return;
  }

  isEditorReady = true;
  const load = createRequire(import.meta.url);
  const file = load.resolve(COMPILER);
  const compiler: SvelteCompiler = load(file);
  acceptUsingIn(compiler);
  const spelling = `${file.charAt(0).toLowerCase()}${file.slice(1)}`;
  const other = load.cache[spelling];
  if (other !== undefined) {
    acceptUsingIn(other.exports);
    return;
  }

  load.cache[spelling] = load.cache[file];
}
