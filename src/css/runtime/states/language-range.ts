const WILDCARD = "*";

/**
 * Whether a language tag is in a range, by the extended filtering of RFC 4647
 * that `:lang()` uses: `en` takes `en-US`, `*-CH` takes `de-CH`, and a missing
 * subtag in between is skipped unless it is a single letter.
 */
export function isInLanguageRange({ tag, range }: {
  tag: string;
  range: string;
}) {
  const [language = "", ...subtags] = tag.toLowerCase().split("-");
  const [first = "", ...wanted] = range.toLowerCase().split("-");
  const isLanguage = first === WILDCARD ? language !== "" : first === language;
  if (!isLanguage) {
    return false;
  }

  let i = 0;
  for (const subtag of wanted) {
    const isAny = subtag === WILDCARD;
    if (isAny) {
      continue;
    }

    while (i < subtags.length && subtags[i] !== subtag) {
      const isSingleton = subtags[i]?.length === 1;
      if (isSingleton) {
        return false;
      }

      i++;
    }

    const isMissing = i >= subtags.length;
    if (isMissing) {
      return false;
    }

    i++;
  }

  return true;
}
