import { parseDefaultLocale, parseInline, parseMessages, readTextIfPresent } from "./catalog.ts";
import type { Entries, Params } from "./catalog.ts";
import { fillEntry, isNamed } from "./catalog.ts";
import { isRightToLeft, localeChain, systemLocale } from "./locale.ts";
import path from "node:path";

/** Strings from outside the catalogs, such as a `.pri` file: the text of a key for a locale, or undefined. */
export type MessageResources = (query: {
  readonly locale: string;
  readonly key: string;
}) => string | undefined;

/** What `createI18n` takes. */
export interface I18nOptions {
  /** The starting locale; the system's when omitted. */
  readonly locale?: string;

  /**
   * The locale whose text fills what the chosen locale lacks; the `default_locale`
   * of the manifest beside `folder`, else the first inline catalog.
   */
  readonly defaultLocale?: string | undefined;

  /** Templates by locale, then key; a key may have plural variants (`items.one`, `items.other`). */
  readonly messages?: Readonly<Record<string, Readonly<Record<string, string>>>>;

  /** Asked before the catalogs, which fill what it lacks (`priResources` of `winui-svelte/i18n/pri`). */
  readonly resources?: MessageResources | undefined;

  /** A `_locales` folder of `<locale>/messages.json` files (Chrome's format), read the first time a locale is needed. */
  readonly folder?: string;

  /** The manifest holding `default_locale`; `manifest.json` beside `folder` by default. */
  readonly manifest?: string;

  /** The text of a file, or undefined when it does not exist; the file system by default (tests). */
  readonly readText?: ((file: string) => string | undefined) | undefined;
}

function firstMessage({ resources, locale, names }: {
  resources: MessageResources;
  locale: string;
  names: readonly string[];
}) {
  for (const key of names) {
    const message = resources({
      locale,
      key
    });
    if (message !== undefined) {
      return message;
    }
  }

  return undefined;
}

/**
 * A translator over inline catalogs and a `_locales` folder. Reading `locale`,
 * `t`, `has` or `flowDirection` inside a Svelte effect or template tracks the
 * locale.
 *
 * `t(key, params)` fills `{name}` from a record, and `$1` to `$9`, `$$` and
 * `$name$` (a `placeholders` entry) as in `messages.json` from a string or an
 * array. When `params.count` is a number, the variant `key.<category>` chosen
 * by `Intl.PluralRules` is used if it exists. Names are matched without case.
 * A key missing from the locale is looked up in its language (`fr-CA`, then
 * `fr`), then in `defaultLocale`, then the key itself is returned. A locale
 * with no catalog, the system's included, resolves the same way. Assigning
 * `locale` switches at run time.
 *
 * `flowDirection` is the `flowDirection` value of a control for the locale.
 *
 * @param options - The catalogs and optionally the starting locale.
 * @returns The reactive translator.
 * @throws {Error} When `messages` or a `messages.json` is malformed.
 */
export function createI18n({ locale, defaultLocale, messages = {}, folder, manifest, readText = readTextIfPresent, resources }: I18nOptions) {
  const inline = parseInline(messages);
  const loaded = new Map<string, Entries | undefined>();
  function entriesOf(tag: string) {
    const isLoaded = loaded.has(tag);
    if (!isLoaded) {
      const text = folder === undefined ? undefined : readText(path.join(folder, tag.replaceAll("-", "_"), "messages.json"));
      loaded.set(tag, text === undefined ? undefined : parseMessages(text));
    }

    return inline.get(tag) ?? loaded.get(tag);
  }
  const manifestText = folder === undefined ? undefined : readText(manifest ?? path.join(path.dirname(folder), "manifest.json"));
  const fallback = defaultLocale ?? (manifestText === undefined ? undefined : parseDefaultLocale(manifestText)) ?? inline.keys().next().value;
  let current = $state(locale ?? systemLocale());
  function find({ key, params }: {
    key: string;
    params: Params;
  }) {
    const count = isNamed(params) ? params["count"] : undefined;
    const names = typeof count === "number" ? [`${key}.${new Intl.PluralRules(current).select(count)}`, key] : [key];
    const message = resources && firstMessage({
      resources,
      locale: current.replaceAll("_", "-"),
      names
    });
    if (message !== undefined) {
      return {
        message,
        placeholders: new Map<string, string>()
      };
    }

    const chain = localeChain({
      locale: current.replaceAll("_", "-"),
      defaultLocale: fallback?.replaceAll("_", "-")
    });
    for (const tag of chain) {
      const entries = entriesOf(tag);
      const entry = names.map(name => entries?.get(name.toLowerCase())).find(found => found !== undefined);
      if (entry !== undefined) {
        return entry;
      }
    }

    return undefined;
  }
  return {
    get locale() {
      return current;
    },
    set locale(value: string) {
      current = value;
    },
    get flowDirection() {
      return isRightToLeft(current) ? "RightToLeft" as const : "LeftToRight" as const;
    },
    has: (key: string) => find({
      key,
      params: []
    }) !== undefined,
    t(key: string, params: Params = {}) {
      const entry = find({
        key,
        params
      });
      return entry === undefined ? key : fillEntry({
        entry,
        params
      });
    }
  };
}
