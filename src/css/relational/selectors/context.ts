import type { TemplateElement } from "./template-elements.ts";
import { type Diagnostic, type Severity, SEVERITY_ERROR } from "#src/css/translate/types.js";

const CLASS_PREFIX = "wsc-";

/** What other elements ask of an element: its number, the states to listen for, and the numbers of what holds it. */
interface Marked {
  readonly number: number;
  readonly states: Set<string>;
  readonly within: Set<number>;
}

/** What resolving the selectors of one component works on and collects. */
export interface Context {
  source: string;
  file: string;
  /** Where the `<style>` content starts in the source. */
  cssStart: number;
  css: string;
  elements: TemplateElement[];
  /** The generated class of each selector resolved, by the selector's text. */
  names: Map<string, string>;
  /** What each selector was resolved to, by its text. */
  resolved: Map<string, string>;
  /** The generated classes each element is given. */
  given: Map<TemplateElement, string[]>;
  /** The elements whose state a selector asks for from another element. */
  marked: Map<TemplateElement, Marked>;
  /** The classes each element is given for as long as an expression holds: a place among an `{#each}`'s items. */
  computed: Map<TemplateElement, Set<string>>;
  /** Rules for generated classes, written at the start of the style so every rule of the author wins a tie. */
  prelude: string[];
  diagnostics: Diagnostic[];
}

/** The generated class for a key, the same one each time the key is asked for. */
export function generatedName({ context, key }: {
  context: Context;
  key: string;
}) {
  const known = context.names.get(key);
  const name = known ?? `${CLASS_PREFIX}${context.names.size + 1}`;
  context.names.set(key, name);
  return name;
}

/** Gives an element a class. */
export function give({ context, element, name }: {
  context: Context;
  element: TemplateElement;
  name: string;
}) {
  context.given.set(element, [...context.given.get(element) ?? [], name]);
}

/** The line and column of an offset in the source. */
export function positionOf({ source, offset }: {
  source: string;
  offset: number;
}) {
  const before = source.slice(0, offset);
  const lines = before.split("\n");
  return {
    line: lines.length,
    column: (lines.at(-1) ?? "").length + 1
  };
}

/** Records a problem with the selector written at `at`. */
export function report({ context, message, at, severity = SEVERITY_ERROR }: {
  context: Context;
  message: string;
  at: number;
  severity?: Severity;
}) {
  context.diagnostics.push({
    severity,
    message,
    file: context.file,
    at: positionOf({
      source: context.source,
      offset: at
    })
  });
}
