import { isRightToLeft, localeChain, systemLocale } from "./locale.ts";
import { z } from "zod";

const catalogsSchema = z.record(z.string().min(1), z.record(z.string().min(1), z.string()));
const PARAMETER = /\{(\w+)\}/gu;

/** What `createI18n` takes. */
export interface I18nOptions {
  /** The starting locale; the system's when omitted. */
  readonly locale?: string;

  /** The locale whose text fills what the chosen locale lacks; the first catalog by default. */
  readonly defaultLocale?: string;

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
 * looked up in its language (`fr-CA`, then `fr`), then in `defaultLocale`,
 * then the key itself is returned. A locale with no catalog, the system's
 * included, resolves the same way. Assigning `locale` switches at run time.
 *
 * `flowDirection` is the `flowDirection` value of a control for the locale.
 *
 * @param options - The catalogs and optionally the starting locale.
 * @returns The reactive translator.
 * @throws {Error} When `messages` is not a catalog.
 */
export function createI18n({ locale, defaultLocale, messages }: I18nOptions) {
  const catalogs = new Map(Object.entries(catalogsSchema.parse(messages)));
  let current = $state(locale ?? systemLocale());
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
        locale: current,
        defaultLocale: defaultLocale ?? catalogs.keys().next().value
      }).map(tag => catalogs.get(tag));
      const template = chain.map(entries => entries?.[variant] ?? entries?.[key]).find(text => text !== undefined);
      return template === undefined ? key : template.replace(PARAMETER, (match, name: string) => String(params[name] ?? match));
    }
  };
}
