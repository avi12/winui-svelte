import type * as bindings from "#src/components/generated/bindings.js";
import type { LevelMetadata } from "#src/components/generated/metadata.js";
import { levels } from "#src/components/generated/metadata.js";
import type { NativeValue } from "#src/winrt/native-value.js";
import { appendFileSync } from "node:fs";
import { z } from "zod";

export type Linked = () => void;

export type Connect = (control: object, props: object, bound: object) => Linked;

// A native failure takes the process down without a message, so the last
// component started is written, synchronously, where this variable says.
const TRACE_FILE = process.env["WINUI_SVELTE_TRACE"];

export function trace(line: string) {
  const isTracing = TRACE_FILE !== undefined;
  if (isTracing) {
    appendFileSync(TRACE_FILE, `${Date.now() % 1_000_000} ${line}\n`);
  }
}

export function isConstructor(value: NativeValue): value is new () => object {
  return typeof value === "function";
}

const elementSchema = z.looseObject({
  opacity: z.number(),
  margin: z.looseObject({})
});

export function isElement(value: object): value is bindings.UIElement {
  return elementSchema.safeParse(value).success;
}

function isConnect(value: NativeValue): value is Connect {
  return typeof value === "function";
}

export function chainOf(name: string) {
  const chain: LevelMetadata[] = [];
  let level: LevelMetadata | undefined = levels[name];
  for (; level !== undefined; level = level.parent === null ? undefined : levels[level.parent]) {
    chain.push(level);
  }

  return chain;
}

export function componentNames() {
  return Object.entries(levels).filter(([, level]) => level.isComponent).map(([name]) => name);
}

export async function loadConnectors() {
  const connectors = new Map<string, Connect>();
  for (const name of componentNames()) {
    const loaded: Record<string, NativeValue> = await import(`#src/components/generated/controls/${name}.svelte.js`);
    const connect = loaded[`connect${name}`];
    if (!isConnect(connect)) {
      throw new Error(`${name} has no connect${name}`);
    }

    connectors.set(name, connect);
  }

  return connectors;
}

export function describe(value: NativeValue) {
  const isObject = typeof value === "object" && value !== null;
  return isObject ? JSON.stringify(value, (_key, part) => typeof part === "bigint" ? String(part) : part) : String(value);
}
