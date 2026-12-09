import { SystemErrorCode } from "#src/runtime/system-error-code.js";
import { readFileSync } from "node:fs";
import { canonicalTag } from "./locale.ts";
import { z } from "zod";

const placeholderSchema = z.object({
  content: z.string()
}).loose();
const messageSchema = z.object({
  message: z.string(),
  placeholders: z.record(z.string(), placeholderSchema).optional()
}).loose();
const messagesFileSchema = z.record(z.string(), messageSchema);
const inlineSchema = z.record(z.string().min(1), z.record(z.string().min(1), z.string()));
const manifestSchema = z.object({
  default_locale: z.string().min(1).optional()
}).loose();
const TOKEN = /\$(?:(\$)|([1-9])|([\w@]+)\$)|\{(\w+)\}/gu;
const NUMBERED = /\$([1-9])/gu;

/** One message: its text and the `placeholders` of a `messages.json` entry, names lowercased. */
export interface Entry {
  readonly message: string;
  readonly placeholders: ReadonlyMap<string, string>;
}

/** What fills a message: positional values for `$1` to `$9`, or named values for `{name}`. */
export type Params = string | readonly string[] | Readonly<Record<string, string | number>>;

/** Messages by lowercase key. */
export type Entries = ReadonlyMap<string, Entry>;

/**
 * Reads the text of a `messages.json`.
 *
 * @param text - The file's text.
 * @returns The messages by lowercase name.
 * @throws {Error} When the text is not JSON or not the messages.json shape.
 */
export function parseMessages(text: string) {
  const entries = new Map<string, Entry>();
  for (const [name, entry] of Object.entries(messagesFileSchema.parse(JSON.parse(text)))) {
    const placeholders = Object.entries(entry.placeholders ?? {}).map(([key, { content }]) => [key.toLowerCase(), content] as const);
    entries.set(name.toLowerCase(), {
      message: entry.message,
      placeholders: new Map(placeholders)
    });
  }

  return entries;
}

/**
 * Checks inline catalogs: locales that hold keys that hold strings.
 *
 * @param data - An object literal or parsed JSON.
 * @returns The messages by locale tag (with hyphens), then lowercase key.
 * @throws {Error} When the data is not that shape.
 */
export function parseInline(data: unknown) {
  const catalogs = new Map<string, Entries>();
  for (const [locale, messages] of Object.entries(inlineSchema.parse(data))) {
    const entries = Object.entries(messages).map(([key, message]) => [key.toLowerCase(), {
      message,
      placeholders: new Map<string, string>()
    }] as const);
    catalogs.set(canonicalTag(locale), new Map(entries));
  }

  return catalogs;
}

/**
 * Reads the `default_locale` key of a manifest.
 *
 * @param text - The `manifest.json` text.
 * @returns The locale, or undefined when the manifest has none.
 * @throws {Error} When the text is not JSON.
 */
export function parseDefaultLocale(text: string) {
  return manifestSchema.parse(JSON.parse(text)).default_locale;
}

/**
 * The text of a file, or undefined when it does not exist.
 *
 * @param file - A path.
 * @returns The text.
 */
export function readTextIfPresent(file: string) {
  try {
    return readFileSync(file, "utf8");
  } catch (error) {
    const isMissing = error instanceof Error && "code" in error && error.code === SystemErrorCode.NOT_FOUND;
    if (isMissing) {
      return undefined;
    }

    throw error;
  }
}

/**
 * Whether the parameters are named values, not positional ones.
 *
 * @param params - What fills a message.
 * @returns True for a record.
 */
export function isNamed(params: Params): params is Readonly<Record<string, string | number>> {
  return typeof params === "object" && !Array.isArray(params);
}

function positionalAt({ values, digit }: {
  values: readonly string[];
  digit: string;
}) {
  return values[Number(digit) - 1] ?? "";
}

/**
 * Fills a message: `$$` is a dollar sign, `$1` to `$9` the positional values,
 * `$NAME$` the content of the message's placeholder of that name (itself
 * filled with the positional values), and `{name}` a named value; a named
 * value that was not given stays as written.
 *
 * @param options - The entry and what fills it.
 * @returns The text.
 */
export function fillEntry({ entry, params }: {
  entry: Entry;
  params: Params;
}) {
  const named = isNamed(params) ? params : {};
  const positional = typeof params === "string" ? [params] : [...isNamed(params) ? [] : params];
  return entry.message.replace(TOKEN, (
    match,
    dollar: string | undefined,
    digit: string | undefined,
    placeholder: string | undefined,
    name: string | undefined
  ) => {
    if (dollar !== undefined) {
      return "$";
    }

    if (digit !== undefined) {
      return positionalAt({
        values: positional,
        digit
      });
    }

    if (placeholder !== undefined) {
      const content = entry.placeholders.get(placeholder.toLowerCase()) ?? "";
      return content.replace(NUMBERED, (_match, number: string) => positionalAt({
        values: positional,
        digit: number
      }));
    }

    return String(named[name ?? ""] ?? match);
  });
}
