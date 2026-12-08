import type { Json } from "#src/messaging/json.js";
import type { NativeValue } from "#src/winrt/native-value.js";
import { read } from "#src/renderer/host/values/reflect.js";
import { z } from "zod";

const MAX_DEPTH = 3;
const MAX_ITEMS = 50;

const metaSchema = z.object({
  loc: z.object({
    file: z.string(),
    line: z.number(),
    column: z.number()
  })
});

/** Where the markup of an element is, as Svelte's development build records it. */
export function sourceOf(element: object) {
  const meta = metaSchema.safeParse(read(element, "__svelte_meta"));
  return meta.success ? meta.data.loc : null;
}

// What needs no walking: the JSON value of a primitive, the name of what JSON
// cannot say.
function leafOf(value: NativeValue) {
  if (typeof value === "string" || typeof value === "boolean") {
    return value;
  }

  if (typeof value === "number") {
    return Number.isFinite(value) ? value : String(value);
  }

  const isEmpty = value === null || value === undefined;
  if (isEmpty) {
    return null;
  }

  return `[${typeof value}]`;
}

function isPlain(value: object) {
  const prototype: unknown = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

// A prop as JSON, cut off by depth and count.
function jsonOf({ value, depth }: {
  value: NativeValue;
  depth: number;
}) {
  let json: Json = null;
  const isObject = typeof value === "object" && value !== null;
  const isShallow = depth < MAX_DEPTH;
  if (!isObject) {
    json = leafOf(value);
  } else if (!isShallow) {
    json = "[object]";
  } else if (Array.isArray(value)) {
    const items: Json[] = [];
    for (const item of value.slice(0, MAX_ITEMS)) {
      const member = jsonOf({
        value: item,
        depth: depth + 1
      });
      items.push(member);
    }

    json = items;
  } else if (isPlain(value)) {
    const members: Record<string, Json> = {};
    for (const key of Object.keys(value).slice(0, MAX_ITEMS)) {
      members[key] = jsonOf({
        value: read(value, key),
        depth: depth + 1
      });
    }

    json = members;
  } else {
    json = `[${value.constructor.name}]`;
  }

  return json;
}

/** An element's current attributes, as JSON. */
export function propsOf(attributes: ReadonlyMap<string, NativeValue>) {
  const props: Record<string, Json> = {};
  for (const [name, value] of attributes) {
    props[name] = jsonOf({
      value,
      depth: 0
    });
  }

  return props;
}
