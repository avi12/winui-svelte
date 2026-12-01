const RIGHT_TO_LEFT = new Set(["ar", "ckb", "dv", "fa", "he", "ps", "sd", "ug", "ur", "yi"]);

/**
 * The system's locale, from Intl.
 *
 * @returns A BCP 47 tag such as `en-US`.
 */
export function systemLocale() {
  return new Intl.DateTimeFormat().resolvedOptions().locale;
}

/**
 * The locales to try, most specific first: the exact locale, its language,
 * then the default locale.
 *
 * @param options - The locale and the default locale.
 * @returns BCP 47 tags (`-` or `_` as given) without repeats.
 */
export function localeChain({ locale, defaultLocale }: {
  locale: string;
  defaultLocale: string | undefined;
}) {
  const language = locale.split(/[-_]/u)[0] ?? locale;
  const chain = new Set([locale, language]);
  const hasDefault = defaultLocale !== undefined;
  if (hasDefault) {
    chain.add(defaultLocale);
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
