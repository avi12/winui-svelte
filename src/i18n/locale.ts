const RIGHT_TO_LEFT = new Set(["ar", "ckb", "dv", "fa", "he", "ps", "sd", "ug", "ur", "yi"]);

/**
 * The system's locale, from Intl.
 *
 * @returns A BCP 47 tag such as `en-US`.
 */
export function systemLocale() {
  return new Intl.DateTimeFormat().resolvedOptions().locale;
}

const REGION_LENGTH = 2;
const SCRIPT_LENGTH = 4;

/**
 * A locale as BCP 47 spells it: the language in lowercase, a script in title
 * case, a region in uppercase, joined by hyphens (`pt_br` is `pt-BR`).
 *
 * @param locale - A tag or a folder name, in any case.
 * @returns The tag.
 */
export function canonicalTag(locale: string) {
  return locale.split(/[-_]/u).map((part, position) => {
    const isLanguage = position === 0;
    if (isLanguage) {
      return part.toLowerCase();
    }

    if (part.length === REGION_LENGTH) {
      return part.toUpperCase();
    }

    const isScript = part.length === SCRIPT_LENGTH;
    return isScript ? `${part.charAt(0).toUpperCase()}${part.slice(1).toLowerCase()}` : part;
  }).join("-");
}

/**
 * The locales to try, most specific first: the exact locale, its language,
 * then the default locale.
 *
 * @param options - The locale and the default locale.
 * @returns BCP 47 tags without repeats.
 */
export function localeChain({ locale, defaultLocale }: {
  locale: string;
  defaultLocale: string | undefined;
}) {
  const exact = canonicalTag(locale);
  const language = exact.split("-")[0] ?? exact;
  const chain = new Set([exact, language]);
  const hasDefault = defaultLocale !== undefined;
  if (hasDefault) {
    chain.add(canonicalTag(defaultLocale));
  }

  return [...chain];
}

/**
 * Whether a language is written right to left.
 *
 * @param languageTag - A BCP 47 or folder-style tag.
 * @returns True for Arabic, Hebrew, Persian and the other right-to-left languages.
 */
export function isRightToLeft(languageTag: string) {
  const language = languageTag.split(/[-_]/u)[0] ?? languageTag;
  return RIGHT_TO_LEFT.has(language.toLowerCase());
}
