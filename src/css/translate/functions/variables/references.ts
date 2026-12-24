import { resolveModernColors } from "#src/css/parse/color/modern-colors.js";
import { replaceCalls } from "#src/css/parse/syntax/calls.js";
import { foldMath } from "#src/css/parse/math/expression/fold.js";
import { parseVariable } from "#src/css/parse/math/values.js";

const VARIABLE_CALL = /(?<![\w-])var\(/giu;
const REFERENCE = /(?<![\w-])var\(\s*(?<name>--[\w-]+)/giu;
const STYLE_TEST = /(?<![\w-])style\((?<test>[^()]*)/giu;
const NAME = /(?<![\w-])--[\w-]+/gu;
const DEFAULT_OPEN: readonly string[] = [];

/** The custom properties a value reads, in `var()` and `style()`. */
export function referencesOf(value: string) {
  const tested = [...value.matchAll(STYLE_TEST)].flatMap(match => [...(match.groups?.["test"] ?? "").matchAll(NAME)]);
  return new Set([...[...value.matchAll(REFERENCE)].map(match => match.groups?.["name"] ?? ""), ...tested.map(([name]) => name)]);
}

/** Whether a custom property is defined by itself, through the others it reads. */
export function isCircular({ name, values }: {
  name: string;
  values: ReadonlyMap<string, string>;
}) {
  const seen = new Set<string>();
  const pending = [...referencesOf(values.get(name) ?? "")];
  for (let read = pending.pop(); read !== undefined; read = pending.pop()) {
    const isNew = !seen.has(read);
    seen.add(read);
    pending.push(...isNew ? referencesOf(values.get(read) ?? "") : []);
  }

  return seen.has(name);
}

/**
 * A value with each `var()` replaced by what it stands for, and so on in that
 * value: what `valueOf` gives, else its fallback, else what `otherwise` gives.
 * A null from both keeps the `var()`, and so does `isKept`, for the ones only
 * the running app can read (a WinUI resource) and for one that names itself.
 */
export function replaceReferences({ value, valueOf, isKept, otherwise = () => null, open = DEFAULT_OPEN }: {
  value: string;
  valueOf(name: string): string | null;
  isKept(name: string): boolean;
  otherwise?(name: string): string | null;
  open?: readonly string[];
}) {
  function inner({ text, names }: {
    text: string;
    names: readonly string[];
  }) {
    const replaced: string = replaceReferences({
      value: text,
      valueOf,
      isKept,
      otherwise,
      open: names
    });
    return replaced;
  }

  return replaceCalls({
    value,
    pattern: VARIABLE_CALL,
    replace(call) {
      const reference = parseVariable(call);
      const isUnreadable = reference === null || open.includes(reference.name);
      if (isUnreadable) {
        return null;
      }

      const { name, fallback } = reference;
      const declared = valueOf(name);
      const isDeclared = declared !== null;
      if (isDeclared) {
        return inner({
          text: declared,
          names: [...open, name]
        });
      }

      if (isKept(name)) {
        return null;
      }

      return fallback === null ? otherwise(name) : inner({
        text: fallback,
        names: open
      });
    }
  });
}

/** A value whose `var()`s are written in, with the math and the colors they complete worked out. */
export function settled(value: string) {
  return resolveModernColors({ value: foldMath(value) });
}
