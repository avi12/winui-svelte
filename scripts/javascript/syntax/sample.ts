/** Where a piece of syntax can stand. */
export const SampleForm = {
  /** The top level of a plain TypeScript module. */
  MODULE: "module",
  /** The top level of a runes module (`.svelte.ts`). */
  RUNES: "runes",
  /** The `<script module>` of a component. */
  COMPONENT: "component",
  /** The body of an async function in a component's instance script. */
  FUNCTION: "function"
} as const;
/** The values of `SampleForm`. */
export type SampleForm = typeof SampleForm[keyof typeof SampleForm];

/**
 * One piece of finished ECMAScript syntax, as a small program that says
 * whether it means what it should: it declares `result`, a string.
 */
export interface SyntaxSample {
  readonly name: string;
  /** The edition of the standard it is in. */
  readonly edition: number;
  /** The proposals it covers, by their names in `proposals.json`. */
  readonly proposals?: readonly string[];
  /** The web features (of the package `web-features`) it covers. */
  readonly webFeatures?: readonly string[];
  readonly code: string;
  readonly result: string;
  /** Where it can stand, when that is not everywhere. */
  readonly forms?: readonly SampleForm[];
  /** Whether the type stripping of Node.js cannot read it, though Node.js runs it: a runes module outside Vite then fails. */
  readonly isRefusedByNodeStripping?: boolean;
}

/** The forms of what only the top level of a module may hold: imports, exports. */
export const MODULE_LEVEL: readonly SampleForm[] = [SampleForm.MODULE, SampleForm.RUNES, SampleForm.COMPONENT];

/** The files beside every sample, for what it imports. */
export const SAMPLE_FILES: Readonly<Record<string, string>> = {
  "note.txt": "text \"quoted\" ${kept}\n",
  "page-one.txt": "first page",
  "page-two.txt": "second page",
  "data.json": "{ \"a\": 1, \"b-c\": [2] }",
  "names.ts": "const first = \"first\";\nexport { first as \"a name\" };\nexport default \"default\";\n"
};
