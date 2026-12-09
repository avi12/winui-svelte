/**
 * The source of an eval'd worker that imports a module beside the caller and
 * runs one of its exports. The module is named without its extension: it is
 * `.ts` while the library runs from source and `.js` once built.
 *
 * @param options - `base`: the caller's `import.meta.url`; `module`: the
 *     module's path from it, without extension; `run`: the export to call.
 * @returns The source for `new Worker(source, { eval: true })`.
 */
export function workerSourceOf({ base, module, run }: {
  readonly base: string;
  readonly module: string;
  readonly run: string;
}) {
  const extension = base.endsWith(".ts") ? "ts" : "js";
  const moduleUrl = new URL(`${module}.${extension}`, base).href;
  return `import(${JSON.stringify(moduleUrl)}).then(module => module.${run}())`;
}
