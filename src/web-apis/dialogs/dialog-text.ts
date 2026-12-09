import { localeChain, systemLocale } from "#src/i18n/locale.js";

const DEFAULT_LOCALE = "en";
const TEXTS = {
  en: {
    title: "Message",
    ok: "OK",
    cancel: "Cancel"
  },
  he: {
    title: "הודעה",
    ok: "אישור",
    cancel: "ביטול"
  },
  fr: {
    title: "Message",
    ok: "OK",
    cancel: "Annuler"
  }
} as const;

type TextLocale = keyof typeof TEXTS;

function isTextLocale(tag: string): tag is TextLocale {
  return tag in TEXTS;
}

/**
 * The words of the dialogs the app does not word itself (the title and the
 * OK and Cancel buttons), in the user's language: the locale, then its
 * language, then English.
 *
 * @param locale - A BCP 47 tag; the system's by default.
 * @returns The title, OK and Cancel texts.
 */
export function dialogText(locale: string = systemLocale()) {
  const tag = localeChain({
    locale,
    defaultLocale: DEFAULT_LOCALE
  }).find(isTextLocale);
  return TEXTS[tag ?? DEFAULT_LOCALE];
}
