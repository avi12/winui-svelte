import { isRightToLeft, localeChain } from "#src/chrome/i18n/locale-chain.js";
import { z } from "zod";

const catalogsSchema = z.record(z.string().min(1), z.record(z.string().min(1), z.string()));
const PARAMETER = /\{(\w+)\}/gu;

/** What `createI18n` takes. */
export interface I18nOptions {
  /** The starting locale; the system's when omitted. */
  readonly locale?: string;

  /** Templates by locale, then key; a key may have plural variants (`items.one`, `items.other`). */
  readonly messages: Readonly<Record<string, Readonly<Record<string, string>>>>;
}

/**
 * A translator over message catalogs. Reading `locale`, `t` or `flowDirection`
 * inside a Svelte effect or template tracks the locale.
 *
 * `t(key, params)` fills `{name}` from `params`. When `params.count` is a
 * number, the variant `key.<category>` chosen by `Intl.PluralRules` (`one`,
 * `other` and so on) is used if it exists. A key missing from the locale is
 * looked up in its language (`fr-CA`, then `fr`), then the key itself is
 * returned.
 *
 * `flowDirection` is the `flowDirection` value of a control for the locale.
 *
 * @param options - The catalogs and optionally the starting locale.
 * @returns The reactive translator.
 * @throws {Error} When `messages` is not a catalog.
 */
export function createI18n({ locale, messages }: I18nOptions) {
  const catalogs = new Map(Object.entries(catalogsSchema.parse(messages)));
  let current = $state(locale ?? new Intl.DateTimeFormat().resolvedOptions().locale);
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
    t(key: string, params: Readonly<Record<string, string | number>> = {}) {
      const { count } = params;
      const variant = typeof count === "number" ? `${key}.${new Intl.PluralRules(current).select(count)}` : key;
      const chain = localeChain({
        uiLanguage: current,
        defaultLocale: undefined
      }).map(tag => catalogs.get(tag.replaceAll("_", "-")));
      const template = chain.map(entries => entries?.[variant] ?? entries?.[key]).find(text => text !== undefined);
      return template === undefined ? key : template.replace(PARAMETER, (match, name: string) => String(params[name] ?? match));
    }
  };
}
