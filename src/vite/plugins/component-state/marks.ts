import { COMPONENT_CODE, COMPONENT_SITES } from "#src/dev/component-swap/slot.js";

/**
 * What a dev run adds to a compiled component to keep its state, and how to
 * take it out again: a runner format build ships none of it, so a dev run that
 * takes over a thread compares its modules without it. The marks are comments,
 * which Vite's module transform leaves where they are, so they find the
 * additions in the code it made of them (it renames `$.push` and `$$keepState`,
 * and moves an import to the top).
 */

const KEEPER_OPEN = "/*keep-open*/";
const KEEPER_BODY = "/*keep-body*/";
const KEEPER_CLOSE = "/*keep-close*/";
const KEEPER_DONE = "/*keep-done*/";
const LINE_MARK = "/*keep-line*/";
const CREATE = "create: () => (";
const CLOSING = ") })";
// Where the keepers are imported from, however the module transform wrote the import
const KEEPER_MODULE = "component-swap/keep";

/** The text before an expression a keeper runs the creation of; `fields` is the JSON of the site's fields. */
export function keeperStart({ keeper, fields }: {
  readonly keeper: string;
  readonly fields: string;
}) {
  return `${KEEPER_OPEN}${keeper}({ runtime: $.push, ${fields}, ${CREATE}${KEEPER_BODY}`;
}

/** The text after an expression a keeper runs the creation of. */
export const KEEPER_END = `${KEEPER_CLOSE}${CLOSING}${KEEPER_DONE}`;

/** The lines that import the keepers into a compiled module; no `;`, which the module transform would leave behind. */
export function keeperImport({ names, runtimeImport }: {
  readonly names: string;
  readonly runtimeImport: string;
}) {
  return `\nimport { ${names} } from ${JSON.stringify(runtimeImport)} ${LINE_MARK}\n`;
}

/** The line that lists the components a compiled component writes. */
export function sitesLine({ component, sites }: {
  readonly component: string;
  readonly sites: string;
}) {
  return `\n${component}[Symbol.for(${JSON.stringify(COMPONENT_SITES)})] = ${sites};${LINE_MARK}\n`;
}

/** The line that gives a compiled component the hash of its module, and what that imports as it is when asked. */
export function codeLine({ component, hash, imports }: {
  readonly component: string;
  readonly hash: string;
  readonly imports: readonly string[];
}) {
  return `\n${component}[Symbol.for(${JSON.stringify(COMPONENT_CODE)})] = { code: ${JSON.stringify(hash)}, imports: () => [${imports.join(", ")}] };${LINE_MARK}\n`;
}

function escaped(text: string) {
  return text.replaceAll(/[$()*+./?[\\\]^{|}]/gu, String.raw`\$&`);
}

function between({ from, to }: {
  readonly from: string;
  readonly to: string;
}) {
  return new RegExp(`${escaped(from)}[^]*?${escaped(to)}`, "gu");
}

const KEEPER_START_PATTERN = between({
  from: KEEPER_OPEN,
  to: KEEPER_BODY
});
const KEEPER_END_PATTERN = between({
  from: KEEPER_CLOSE,
  to: KEEPER_DONE
});
const MARKED_LINE = new RegExp(`\\n[^\\n]*${LINE_MARK.replaceAll("*", "\\*")}\\n`, "gu");
// The `;` the module transform puts after a `}` that an import it takes to the top followed
const LEFT_SEMICOLON = new RegExp(`(?<=\\});(?=\\n\\s*${LINE_MARK.replaceAll("*", "\\*")})`, "gu");
// The import of the keepers, as the module transform wrote it at the top of the module
const KEEPER_IMPORT_LINE = new RegExp(`^const __vite_ssr_import_\\d+__ = await __vite_ssr_import__\\("[^"\\n]*${KEEPER_MODULE}\\.[jt]s"[^\\n]*\\n`, "mu");

/** A module's code without the state keeping: the code of a build that carries none. */
export function withoutStateKeeping(code: string) {
  return code
    .replace(KEEPER_IMPORT_LINE, "")
    .replaceAll(LEFT_SEMICOLON, "")
    .replaceAll(MARKED_LINE, "")
    .replaceAll(KEEPER_END_PATTERN, "")
    .replaceAll(KEEPER_START_PATTERN, "")
    .replaceAll(LINE_MARK, "");
}
