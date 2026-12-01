import { z } from "zod";

const catalogsSchema = z.record(z.string().min(1), z.record(z.string().min(1), z.string()));

/** Message templates by locale, then by key: `{ en: { greeting: "Hello, {name}" } }`. */
export type Catalogs = Readonly<Record<string, Readonly<Record<string, string>>>>;

/**
 * Checks that loaded data is a message catalog: locales that hold keys that
 * hold strings.
 *
 * @param data - Parsed JSON or an object literal.
 * @returns The catalogs, by locale tag with hyphens (`en-US`).
 * @throws {Error} When the data is not that shape.
 */
export function parseCatalogs(data: unknown) {
  const parsed = catalogsSchema.parse(data);
  const catalogs = new Map<string, ReadonlyMap<string, string>>();
  for (const [locale, entries] of Object.entries(parsed)) {
    catalogs.set(locale.replaceAll("_", "-"), new Map(Object.entries(entries)));
  }

  return catalogs;
}
