const PLURAL_KEYWORD = "plural";
const OTHER = "other";
const EXACT = /^=(\d+)$/u;
const OPEN = "{";
const CLOSE = "}";

/** The values a template names: `{name}` and the count of `{n, plural, ...}`. */
export type TemplateParams = Readonly<Record<string, string | number>>;

function closingIndex({ text, start }: {
  text: string;
  start: number;
}) {
  let depth = 0;
  for (let i = start; i < text.length; i += 1) {
    if (text[i] === OPEN) {
      depth += 1;
    }

    if (text[i] === CLOSE) {
      depth -= 1;
    }

    const isClosed = depth === 0;
    if (isClosed) {
      return i;
    }
  }

  return -1;
}

const PLAIN = /\{(\w+)\}/gu;

function fillPlain({ text, params }: {
  text: string;
  params: TemplateParams;
}) {
  return text.replace(PLAIN, (match, name: string) => String(params[name] ?? match));
}

function splitPlural(inner: string) {
  const [name = "", kind = "", ...rest] = inner.split(",");
  const isPlural = kind.trim() === PLURAL_KEYWORD;
  return {
    name: name.trim(),
    body: isPlural ? rest.join(",") : undefined
  };
}

function pluralBranches(body: string) {
  const branches = new Map<string, string>();
  let rest = body;
  while (rest.trim() !== "") {
    const open = rest.indexOf(OPEN);
    if (open === -1) {
      break;
    }

    const close = closingIndex({
      text: rest,
      start: open
    });
    if (close === -1) {
      break;
    }

    branches.set(rest.slice(0, open).trim(), rest.slice(open + 1, close));
    rest = rest.slice(close + 1);
  }

  return branches;
}

function pluralText({ branches, count, locale }: {
  branches: ReadonlyMap<string, string>;
  count: number;
  locale: string;
}) {
  const exact = [...branches].find(([selector]) => EXACT.exec(selector)?.[1] === String(count));
  const category = new Intl.PluralRules(locale).select(count);
  const text = exact?.[1] ?? branches.get(category) ?? branches.get(OTHER) ?? "";
  return text.replaceAll("#", new Intl.NumberFormat(locale).format(count));
}

/**
 * Fills a message: `{name}` is a parameter, and `{count, plural, one {# item}
 * other {# items}}` picks a branch with `Intl.PluralRules` (`=0` matches that
 * number exactly, `#` is the formatted count). A parameter that was not given
 * stays as written; a branch may hold `{name}` parameters.
 *
 * @param options - The template, the parameters and the locale that decides plurals.
 * @returns The text.
 */
export function fillTemplate({ template, params, locale }: {
  template: string;
  params: TemplateParams;
  locale: string;
}) {
  let result = "";
  let i = 0;
  while (i < template.length) {
    const character = template[i] ?? "";
    const isPlain = character !== OPEN;
    if (isPlain) {
      result += character;
      i += 1;
      continue;
    }

    const close = closingIndex({
      text: template,
      start: i
    });
    if (close === -1) {
      return result + template.slice(i);
    }

    const inner = splitPlural(template.slice(i + 1, close));
    const value = params[inner.name];
    const isPlural = inner.body !== undefined && value !== undefined;
    if (isPlural) {
      result += fillPlain({
        text: pluralText({
          branches: pluralBranches(inner.body ?? ""),
          count: Number(value),
          locale
        }),
        params
      });
    } else {
      result += value === undefined ? template.slice(i, close + 1) : String(value);
    }

    i = close + 1;
  }

  return result;
}
