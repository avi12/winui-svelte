import path from "node:path";
import { z } from "zod";

/**
 * The runner format of a thread (`build.threadFormat: "runner"`): what the dev
 * server would answer the thread's module runner, written at build time, so a
 * built app runs the thread through a module runner fed from these files and
 * a dev run that starts later swaps only the modules that differ.
 */
export const RUNNER_FOLDER = "runner";

/** The folder of the runner format, beside it, with a copy of each external module. */
export const EXTERNALS_FOLDER = "externals";

const MANIFEST_VERSION = 1;

const externalSchema = z.object({
  externalize: z.string(),
  type: z.string()
});

const moduleSchema = z.looseObject({
  code: z.string(),
  id: z.string()
});

const builtinSchema = z.union([
  z.object({
    type: z.literal("string"),
    value: z.string()
  }),
  z.object({
    type: z.literal("RegExp"),
    source: z.string(),
    flags: z.string()
  })
]);

const manifestSchema = z.object({
  version: z.literal(MANIFEST_VERSION),
  entry: z.string(),
  builtins: z.array(builtinSchema),
  requests: z.record(z.string(), z.union([z.string(), externalSchema])),
  modules: z.record(z.string(), moduleSchema),
  externals: z.record(z.string(), z.string())
});

/** A thread's runner format: its entry, each request the runner makes and the module or external that answers it. */
export type ThreadManifest = z.infer<typeof manifestSchema>;

/** The file of a thread's runner format in a build's output. */
export function manifestFile({ outDirectory, thread }: { readonly outDirectory: string; readonly thread: string }) {
  return path.join(outDirectory, RUNNER_FOLDER, `${thread}.json`);
}

/** Writes the version a manifest is read back with. */
export function versioned(manifest: Omit<ThreadManifest, "version">) {
  return {
    version: MANIFEST_VERSION,
    ...manifest
  } satisfies ThreadManifest;
}

/** Reads a manifest the build wrote; undefined when it is missing or from another version. */
export function parseManifest(text: string) {
  const parsed = manifestSchema.safeParse(JSON.parse(text));
  return parsed.success ? parsed.data : undefined;
}

const PATH_REQUEST = /^(?:\/|[a-z]:[\\/]|file:)/iu;

/**
 * The key of a request: a path asks for one module wherever it is asked from,
 * and a bare name resolves from its importer.
 */
export function requestKey({ specifier, importer }: { readonly specifier: string; readonly importer: string | undefined }) {
  return PATH_REQUEST.test(specifier) ? specifier : `${specifier}\0${importer ?? ""}`;
}
