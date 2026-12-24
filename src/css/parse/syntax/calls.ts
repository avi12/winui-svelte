import { matchingParenthesis } from "./split.ts";

const OPAQUE = /url\([^)]*\)|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'/giu;

/** A value with its strings and `url()`s blanked, at the same offsets: what is searched for functions. */
export function withoutStrings(value: string) {
  return value.replaceAll(OPAQUE, text => " ".repeat(text.length));
}

/**
 * Replaces each outermost call `pattern` finds in a value, strings and `url()`
 * left alone; `replace` returns null to keep a call as written, and `rest`
 * works on the text between the calls.
 */
export function replaceCalls({ value, pattern, replace, rest = text => text }: {
  value: string;
  /** A global pattern that ends after the opening parenthesis. */
  pattern: RegExp;
  replace(call: string): string | null;
  rest?(text: string): string;
}) {
  const searched = withoutStrings(value);
  let result = "";
  let index = 0;
  for (const match of searched.matchAll(pattern)) {
    const isInsideEarlier = match.index < index;
    const end = isInsideEarlier ? value.length : matchingParenthesis({
      text: searched,
      open: match.index + match[0].length - 1
    }) + 1;
    const isUnclosed = isInsideEarlier || end > value.length;
    if (isUnclosed) {
      continue;
    }

    const call = value.slice(match.index, end);
    result += rest(value.slice(index, match.index)) + (replace(call) ?? call);
    index = end;
  }

  return result + rest(value.slice(index));
}
