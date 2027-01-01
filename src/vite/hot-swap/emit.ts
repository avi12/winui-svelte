/** The swap handle the rewritten module talks to (`runtime.ts`). */
export const SWAP = "__winuiSwap";
// What a value made again is assigned from, which no variable of the module is named
const VALUE = "__winuiValue";
/** The local name `beginSwap` is imported under. */
export const BEGIN_SWAP = "__winuiBeginSwap";
/** The local name `beginPackageSwap` is imported under. */
export const BEGIN_PACKAGE_SWAP = "__winuiBeginPackageSwap";
/** The local that holds an anonymous default export. */
export const DEFAULT_LOCAL = "__winuiDefault";
/** The key a default export is swapped under. */
export const DEFAULT_KEY = "default";
/**
 * A pattern's values are kept under its names, which cannot clash with a
 * binding's name.
 */
export const PATTERN_KEY_PREFIX = "#";

/**
 * Quotes text as a JavaScript string literal.
 * @param text The text to quote.
 */
export function quoted(text: string) {
  return JSON.stringify(text);
}

/**
 * The code that makes a function or class a stable forwarder.
 * @param options The key, the value's code and whether it is a class.
 */
export function forwardCall({ key, value, isClass }: {
  key: string;
  value: string;
  isClass: boolean;
}) {
  return `${SWAP}.forward({ key: ${quoted(key)}, value: ${value}, shouldPatchInstances: ${isClass} })`;
}

/**
 * Wrapped in a property so that an anonymous function or class keeps its
 * name (`f.name === "f"`), as it would assigned to the binding directly.
 * @param options The binding's name and the value's code.
 */
export function namedValue({ name, value }: {
  name: string;
  value: string;
}) {
  return `({ ${quoted(name)}: ${value} })[${quoted(name)}]`;
}

function readsList(reads: readonly string[]) {
  return `() => [${reads.join(", ")}]`;
}

/**
 * The code that takes the previous evaluation's value when its signature
 * still matches, and evaluates `value` otherwise.
 * @param options The key, the initialiser's signature, its code and the imports it reads.
 */
export function keptCall({ key, signature, value, reads = [] }: {
  key: string;
  signature: string;
  value: string;
  /** The imported names the initialiser reads: the value is made again once one of them is another value. */
  reads?: readonly string[];
}) {
  const quotedKey = quoted(key);
  const readsOption = reads.length === 0 ? "" : `, reads: ${readsList(reads)}`;
  const check = `${SWAP}.has({ key: ${quotedKey}, signature: ${quoted(signature)}${readsOption} })`;
  return `${check} ? ${SWAP}.take(${quotedKey}) : ${value}`;
}

/**
 * The code that holds a value for the next evaluation.
 * @param options The key and the value's code.
 */
export function heldValue({ key, value }: {
  key: string;
  value: string;
}) {
  return `${SWAP}.hold({ key: ${quoted(key)}, value: ${value} })`;
}

/**
 * The code before and after the initialiser of a value made from imports
 * (`ModuleSwap.derived`), which stays where it is in the source.
 * @param options The key, the signature, the imports read, and the name or pattern declared.
 */
export function derivedParts({ key, signature, reads, isKept, isPattern, target, names }: {
  key: string;
  signature: string;
  reads: readonly string[];
  isKept: boolean;
  isPattern: boolean;
  target: string;
  /** The variables that `target` names. */
  names: readonly string[];
}) {
  const options = [
    `key: ${quoted(key)}`,
    `signature: ${quoted(signature)}`,
    `isKept: ${isKept}`,
    `isPattern: ${isPattern}`,
    `reads: ${readsList(reads)}`,
    `variables: () => [${names.join(", ")}]`,
    `assign: ${VALUE} => { (${target} = ${VALUE}); }`
  ];
  return {
    before: `${SWAP}.derived({ ${options.join(", ")}, make: () => (`,
    after: ") })"
  };
}

/**
 * The code that names a value its initialiser alone cannot make again.
 * @param options The key and the imports it reads.
 */
export function staysCall({ key, reads }: {
  key: string;
  reads: readonly string[];
}) {
  return `${SWAP}.stays({ key: ${quoted(key)}, reads: ${readsList(reads)} });`;
}
