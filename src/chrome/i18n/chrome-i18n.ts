import { createI18n } from "#src/i18n/i18n.svelte.js";
import { detectLanguage } from "#src/i18n/detect-language.js";
import { canonicalTag, isRightToLeft, systemLocale } from "#src/i18n/locale.js";
import { resolveIdentity } from "#src/chrome/runtime/identity.js";
import path from "node:path";

const MAX_SUBSTITUTIONS = 9;
const FALLBACK_LANGUAGE = "en-US";
const MESSAGE_REFERENCE = /__MSG_([\w@]+)__/gu;

function folderName(languageTag: string) {
  return languageTag.replaceAll("-", "_");
}

/** What `new ChromeI18n` takes; every part has a real default. */
export interface ChromeI18nOptions {
  /** The app's folder, holding `_locales` and `manifest.json`; the app's root by default. */
  readonly root?: string;

  /** The `_locales` folder; `<root>/_locales` by default. */
  readonly localesFolder?: string;

  /** The manifest's `default_locale`; read from `<root>/manifest.json` when it has one. */
  readonly defaultLocale?: string;

  /** The value of `@@extension_id`; the app's id by default. */
  readonly extensionId?: string;

  /** The UI language as a BCP 47 tag; the system's by default. */
  readonly uiLanguage?: string;

  /** The languages the user reads, most preferred first; the UI language by default. */
  readonly acceptLanguages?: readonly string[];

  /** The text of a file, or undefined when it does not exist; the file system by default (tests). */
  readonly readText?: (file: string) => string | undefined;
}

/**
 * `chrome.i18n` for a native app: `getMessage` is synchronous, reads the
 * standard `_locales/<locale>/messages.json` files, and falls back from the
 * exact locale to its language to the manifest's default locale, message by
 * message. `getMessage` cannot reject; an unknown name gives an empty string,
 * as in Chrome.
 *
 * Nothing runs when this module is imported; the files are read the first time
 * a message is asked for.
 */
export class ChromeI18n {
  /** The UI language as a BCP 47 tag; `navigator.language` is the same. */
  readonly uiLanguage: string;

  /** The user's languages, most preferred first; `navigator.languages` is the same. */
  readonly languages: readonly string[];

  private readonly options: ChromeI18nOptions;
  private rootFolder: string | undefined;
  private translator: ReturnType<typeof createI18n> | undefined;

  constructor(options: ChromeI18nOptions = {}) {
    this.options = options;
    this.uiLanguage = canonicalTag(options.uiLanguage ?? (systemLocale() || FALLBACK_LANGUAGE));
    this.languages = options.acceptLanguages?.map(canonicalTag) ?? [this.uiLanguage];
  }

  /**
   * The message of the current locale, filled with the substitutions.
   *
   * @param messageName - A key of `messages.json` or a predefined `@@` name.
   * @param substitutions - Up to nine values for `$1` to `$9`.
   * @returns The text, or an empty string when no locale has the name.
   */
  getMessage(messageName: string, substitutions?: string | readonly string[]) {
    const predefined = this.predefined(messageName.toLowerCase());
    const isPredefined = predefined !== undefined;
    if (isPredefined) {
      return predefined;
    }

    const values = typeof substitutions === "string" ? [substitutions] : substitutions ?? [];
    const hasTooMany = values.length > MAX_SUBSTITUTIONS;
    if (hasTooMany) {
      return "";
    }

    const translator = this.translate();
    return translator.has(messageName) ? translator.t(messageName, values) : "";
  }

  /**
   * Fills the `__MSG_name__` references of a text, as Chrome does in a manifest or a
   * style sheet: each becomes the message of that name (`@@` names too), empty when
   * no locale has it.
   *
   * @param text - The text, such as the content of `manifest.json`.
   * @returns The text with the messages in.
   */
  localize(text: string) {
    return text.replaceAll(MESSAGE_REFERENCE, (_match, name: string) => this.getMessage(name));
  }

  /**
   * The UI language of the app.
   *
   * @returns A BCP 47 tag such as `en-US`.
   */
  getUILanguage() {
    return this.uiLanguage;
  }

  /**
   * The languages the user reads.
   *
   * @returns BCP 47 tags, most preferred first.
   */
  getAcceptLanguages() {
    return Promise.resolve([...this.languages]);
  }

  /**
   * Guesses the language of a text from its script.
   *
   * @param text - The text.
   * @returns The languages by share, `und` when the script does not tell.
   */
  detectLanguage(text: string) {
    return Promise.resolve(detectLanguage(text));
  }

  private root() {
    this.rootFolder ??= this.options.root ?? resolveIdentity().root;
    return this.rootFolder;
  }

  private translate() {
    const root = this.root();
    this.translator ??= createI18n({
      locale: this.uiLanguage,
      defaultLocale: this.options.defaultLocale,
      folder: this.options.localesFolder ?? path.join(root, "_locales"),
      manifest: path.join(root, "manifest.json"),
      readText: this.options.readText
    });
    return this.translator;
  }

  private predefined(name: string) {
    const isRtl = isRightToLeft(this.uiLanguage);
    const values = new Map([
      ["@@ui_locale", folderName(this.uiLanguage)],
      ["@@bidi_dir", isRtl ? "rtl" : "ltr"],
      ["@@bidi_reversed_dir", isRtl ? "ltr" : "rtl"],
      ["@@bidi_start_edge", isRtl ? "right" : "left"],
      ["@@bidi_end_edge", isRtl ? "left" : "right"]
    ]);
    const isExtensionId = name === "@@extension_id";
    if (isExtensionId) {
      return this.options.extensionId ?? resolveIdentity().id;
    }

    return values.get(name);
  }
}
