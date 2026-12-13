import raw from "../../../webstorm/src/main/resources/winui-ide-data.json" with { type: "json" };
import { mappingEntries, MappingKind } from "winui-svelte-ide/convert/conversion-table.ts";
import { z } from "zod";

const easingSchema = z.object({
  name: z.string(),
  kind: z.enum(["bezier", "steps"]),
  points: z.array(z.number()).optional(),
  count: z.number().optional(),
  jump: z.string().optional()
});
const dataSchema = z.object({
  easings: z.array(easingSchema),
  shadowDepths: z.array(
    z.object({
      depth: z.number(),
      use: z.string()
    })
  ),
  unsupportedProperties: z.array(
    z.object({
      name: z.string(),
      reason: z.string()
    })
  ),
  materials: z.array(
    z.object({
      name: z.string(),
      light: z.string(),
      dark: z.string(),
      isTranslucent: z.boolean()
    })
  ),
  translateKeys: z.array(z.string()),
  lackingCursors: z.array(
                    z.object({
    name: z.string(),
    spells: z.string()
  })
                  ),
  cursors: z.array(
             z.object({
    name: z.string(),
    shape: z.string()
  })
           )
});
const data = dataSchema.parse(raw);
const unsupported = new Map(data.unsupportedProperties.map(property => [property.name, property.reason]));
const cursors = new Map(data.cursors.map(cursor => [cursor.name, cursor.shape]));
const lackingCursors = new Map(data.lackingCursors.map(cursor => [cursor.name, cursor.spells]));
const handled = new Set(data.translateKeys);
const targets = new Map<string, string[]>();
for (const [, mapping] of mappingEntries()) {
  const isConvertible = mapping.kind !== MappingKind.UNSUPPORTED;
  if (isConvertible) {
    targets.set(mapping.cssProperty, [...targets.get(mapping.cssProperty) ?? [], mapping.winuiProperty]);
  }
}

/**
 * The named easings (`ease`, `step-end`) and the curves they draw.
 */
export function namedEasings() {
  return data.easings;
}

/**
 * The shadow depths WinUI uses, shallow to deep, with what each is for.
 */
export function shadowDepths() {
  return data.shadowDepths;
}

/**
 * The window materials (`mica`, `acrylic`) with the light and dark color each shows.
 */
export function materials() {
  return data.materials;
}

/**
 * The `cursor` keywords with the WinUI cursor shape (`Hand`, `SizeWestEast`) each shows.
 */
export function cursorShapes() {
  return cursors;
}

const WEB_ONLY_PREFIX = "web:";

function webOnlyCursorShape(spells: string) {
  return `${WEB_ONLY_PREFIX}${spells}`;
}

/** The standard keyword a web-only preview shape draws (`zoom-in`), or undefined for a WinUI shape. */
export function webOnlySpelling(shape: string) {
  return shape.startsWith(WEB_ONLY_PREFIX) ? shape.slice(WEB_ONLY_PREFIX.length) : undefined;
}

/**
 * Every `cursor` keyword an editor offers, with its preview shape: the WinUI shape, or for a keyword WinUI cannot
 * show the web-only drawing of the standard keyword it spells (`-webkit-zoom-in` draws `zoom-in`).
 */
export function offeredCursorShapes() {
  return new Map([...cursors, ...[...lackingCursors].map(([name, spells]) => [name, webOnlyCursorShape(spells)] satisfies [string, string])]);
}

/**
 * The reason a CSS property has no WinUI meaning, for every property the library names one for.
 */
export function unsupportedReasons() {
  return unsupported;
}

/**
 * The WinUI properties a CSS property sets (`border-radius` sets `CornerRadius`).
 */
export function winuiTargets() {
  return targets;
}

/**
 * Whether the CSS translation handles a property.
 */
export function isHandledProperty(property: string) {
  return handled.has(property);
}
