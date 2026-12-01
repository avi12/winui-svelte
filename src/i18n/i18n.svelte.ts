import { parseCatalogs } from "./catalog-schema.ts";
import type { Catalogs } from "./catalog-schema.ts";
import { fillTemplate } from "./message-template.ts";
import type { TemplateParams } from "./message-template.ts";
import { isRightToLeft, localeChain } from "#src/chrome/i18n/locale-chain.js";

/** The reading direction of a locale. */
export type TextDirection = "ltr" | "rtl";

/** What `flowDirection` of a control takes for a direction. */
export type FlowDirectionName = "LeftToRight" | "RightToLeft";

/** What `createI18n` takes. */
export interface I18nOptions {
  /** The starting locale; the system's when omitted. */
  readonly locale?: string;

  /** Tried last when a key is missing from the locale and its language. */
  readonly fallbackLocale?: string;

  /** Templates by locale, then key; checked against the catalog shape. */
  readonly messages: Catalogs;
}

/** The formatters of the current locale. */
export interface I18nFormat {
  number(value: number, options?: Intl.NumberFormatOptions): string;
  date(value: Date | number, options?: Intl.DateTimeFormatOptions): string;
  relativeTime(args: {
    value: number;
    unit: Intl.RelativeTimeFormatUnit;
    options?: Intl.RelativeTimeFormatOptions;
  }): string;
  list(values: readonly string[], options?: Intl.ListFormatOptions): string;
}

/** A reactive translator. */
export interface I18n {
  /** The current locale tag; assigning it re-renders every binding that read `t`, `format` or `direction`. */
  locale: string;

  /** `ltr` or `rtl`, from the current locale. */
  readonly direction: TextDirection;

  /** The `flowDirection` value of a control for the current direction. */
  readonly flowDirection: FlowDirectionName;

  /** The locales that have messages. */
  readonly locales: readonly string[];

  /** The text of a key with its parameters; the key itself when no locale in the chain has it. */
  t(key: string, params?: TemplateParams): string;

  readonly format: I18nFormat;
}

/**
 * The control `flowDirection` value of a text direction.
 *
 * @param direction - `ltr` or `rtl`.
 * @returns `LeftToRight` or `RightToLeft`.
 */
export function flowDirectionOf(direction: TextDirection) {
  return direction === "rtl" ? "RightToLeft" as const : "LeftToRight" as const;
}

function systemLocale() {
  return new Intl.DateTimeFormat().resolvedOptions().locale;
}

function hyphenatedChain({ locale, fallbackLocale }: {
  locale: string;
  fallbackLocale: string | undefined;
}) {
  return localeChain({
    uiLanguage: locale,
    defaultLocale: fallbackLocale
  }).map(tag => tag.replaceAll("_", "-"));
}

/**
 * A translator over message catalogs, built on Intl. Reading `locale`, `t`,
 * `direction` or `format` inside a Svelte effect or template tracks the locale.
 *
 * @param options - The catalogs, and optionally the locale and the fallback.
 * @returns The reactive translator.
 * @throws {Error} When `messages` is not a catalog.
 */
export function createI18n({ locale, fallbackLocale, messages }: I18nOptions) {
  const catalogs = parseCatalogs(messages);
  let current = $state(locale ?? systemLocale());
  const chain = $derived.by(() => hyphenatedChain({
    locale: current,
    fallbackLocale
  }));
  const direction = $derived<TextDirection>(isRightToLeft(current) ? "rtl" : "ltr");
  return {
    get locale() {
      return current;
    },
    set locale(value: string) {
      current = value;
    },
    get direction() {
      return direction;
    },
    get flowDirection() {
      return flowDirectionOf(direction);
    },
    locales: [...catalogs.keys()],
    t(key, params = {}) {
      const template = chain.map(tag => catalogs.get(tag)?.get(key)).find(text => text !== undefined);
      return template === undefined ? key : fillTemplate({
        template,
        params,
        locale: current
      });
    },
    format: {
      number: (value, options?) => new Intl.NumberFormat(current, options).format(value),
      date: (value, options?) => new Intl.DateTimeFormat(current, options).format(value),
      relativeTime: ({ value, unit, options }) => new Intl.RelativeTimeFormat(current, options).format(value, unit),
      list: (values, options?) => new Intl.ListFormat(current, options).format(values)
    }
  } satisfies I18n;
}
