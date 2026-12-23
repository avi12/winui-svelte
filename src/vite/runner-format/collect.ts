import type { ThreadManifest } from "./manifest.ts";
import { requestKey } from "./manifest.ts";
import path from "node:path";
import { z } from "zod";

/**
 * Walks a thread's modules as its module runner would: asks the dev server's
 * window environment for the entry, then for each import its code makes, and
 * keeps every answer by the request the runner will make.
 */

// The runner's import calls, as Vite's transform writes them: the specifier,
// then the names imported, when they are named.
const IMPORT_CALL = /__vite_ssr_(?<dynamic>dynamic_)?import__\((?<specifier>"(?:[^"\\]|\\.)*")(?:,\s*\{"?importedNames"?:(?<names>\[[^\]]*\])\})?/gu;
const DATA_URL = "data:";

const externalSchema = z.object({
  externalize: z.string(),
  type: z.string()
});

const moduleSchema = z.looseObject({
  code: z.string(),
  id: z.string(),
  file: z.string().nullable().optional()
});

// The server's answer: an external module Node loads, or a module's code
async function fetchOne({ source, request }: { readonly source: ModuleSource; readonly request: Request }) {
  const answer = await source.fetchModule(request.specifier, request.importer);
  const external = externalSchema.safeParse(answer);
  return {
    request,
    external: external.success ? external.data : undefined,
    module: external.success ? undefined : moduleSchema.parse(answer)
  };
}

const namesSchema = z.array(z.string());

/** How a thread uses an external module: what the build bundles for it (`bundleExternals`). */
export interface ExternalUse {
  readonly type: string;
  /** The specifiers it was asked by: a native module is bundled by its name, never its file. */
  readonly specifiers: Set<string>;
  readonly names: Set<string>;
  isNamespace: boolean;
}

/** What `collectThread` asks: the window environment's `fetchModule` and its builtins. */
export interface ModuleSource {
  fetchModule(specifier: string, importer: string | undefined): Promise<unknown>;
  readonly builtins: ThreadManifest["builtins"];
}

interface Request {
  readonly specifier: string;
  readonly importer: string | undefined;
}

function builtinTest(builtins: ThreadManifest["builtins"]) {
  const tests = builtins.map(builtin => builtin.type === "string" ? builtin.value : new RegExp(builtin.source, builtin.flags));
  return (specifier: string) => tests.some(test => typeof test === "string" ? test === specifier : test.test(specifier));
}

function importsOf({ code, url }: { readonly code: string; readonly url: string }) {
  return [...code.matchAll(IMPORT_CALL)].map(({ groups }) => {
    const raw = z.string().parse(JSON.parse(groups?.["specifier"] ?? "\"\""));
    const isDynamic = groups?.["dynamic"] !== undefined;
    // The runner reads a dynamic import's relative specifier from the importer's URL
    const isRelative = isDynamic && raw.startsWith(".");
    const specifier = isRelative ? path.posix.join(path.posix.dirname(url), raw) : raw;
    const names = groups?.["names"] === undefined ? undefined : namesSchema.parse(JSON.parse(groups["names"]));
    return {
      specifier,
      names: isDynamic ? undefined : names
    };
  });
}

function addExternal({ externals, answer, specifier }: {
  readonly externals: Map<string, ExternalUse>;
  readonly answer: {
     readonly externalize: string;
     readonly type: string 
  };
  readonly specifier: string;
}) {
  const use = externals.get(answer.externalize) ?? {
    type: answer.type,
    specifiers: new Set<string>(),
    names: new Set<string>(),
    isNamespace: false
  };
  use.specifiers.add(specifier);
  externals.set(answer.externalize, use);
}

// The imports of a module the runner will ask for, from its file, as the runner asks
function importsToFollow({ answer, isBuiltin, bySpecifier }: {
  readonly answer: {
     readonly code: string;
     readonly id: string;
     readonly file?: string | null | undefined;
     // noinspection JSUnusedLocalSymbols: an index signature names its key for the reader
     readonly [key: string]: unknown 
  };
  readonly isBuiltin: (specifier: string) => boolean;
  readonly bySpecifier: Map<string, ImportedNames>;
}) {
  const importer = answer.file ?? answer.id;
  const url = typeof answer["url"] === "string" ? answer["url"] : answer.id;
  const followed = importsOf({
    code: answer.code,
    url
  }).filter(({ specifier }) => !specifier.startsWith(DATA_URL) && !isBuiltin(specifier));
  for (const { specifier, names } of followed) {
    recordNames({
      bySpecifier,
      specifier,
      names
    });
  }

  return followed.map(({ specifier }) => ({
    specifier,
    importer
  }) satisfies Request);
}

/**
 * Collects a thread's runner format from its entry.
 *
 * @returns The manifest without its externals' copies, and how the thread uses each external.
 */
export async function collectThread({ source, entry }: { readonly source: ModuleSource; readonly entry: string }) {
  const isBuiltin = builtinTest(source.builtins);
  const requests: ThreadManifest["requests"] = {};
  const modules: ThreadManifest["modules"] = {};
  const externals = new Map<string, ExternalUse>();
  const bySpecifier = new Map<string, ImportedNames>();
  let pending: Request[] = [{
    specifier: entry,
    importer: undefined
  }];
  while (pending.length > 0) {
    const batch = pending.filter(request => !(requestKey(request) in requests));
    pending = [];
    const answers = await Promise.all(
                            batch.map(request => fetchOne({
      source,
      request
    }))
                          );
    for (const { request, external, module: answer } of answers) {
      if (external !== undefined) {
        requests[requestKey(request)] = external;
        addExternal({
          externals,
          answer: external,
          specifier: request.specifier
        });
        continue;
      }

      if (answer === undefined) {
        continue;
      }

      requests[requestKey(request)] = answer.id;

      if (answer.id in modules) {
        continue;
      }

      modules[answer.id] = answer;
      pending.push(
        ...importsToFollow({
          answer,
          isBuiltin,
          bySpecifier
        })
      );
    }
  }

  foldNames({
    uses: externals,
    bySpecifier
  });
  return {
    manifest: {
      entry,
      builtins: source.builtins,
      requests,
      modules
    },
    externals
  };
}

interface ImportedNames {
  readonly names: Set<string>;
  isNamespace: boolean;
}

function recordNames({ bySpecifier, specifier, names }: {
  readonly bySpecifier: Map<string, ImportedNames>;
  readonly specifier: string;
  readonly names: string[] | undefined;
}) {
  const entry = bySpecifier.get(specifier) ?? {
    names: new Set<string>(),
    isNamespace: false
  };
  for (const name of names ?? []) {
    entry.names.add(name);
  }

  entry.isNamespace ||= names === undefined;
  bySpecifier.set(specifier, entry);
}

// The names are known by specifier, and an external by the specifiers that resolved to it
function foldNames({ uses, bySpecifier }: { readonly uses: Map<string, ExternalUse>; readonly bySpecifier: Map<string, ImportedNames> }) {
  for (const use of uses.values()) {
    for (const specifier of use.specifiers) {
      const entry = bySpecifier.get(specifier);
      for (const name of entry?.names ?? []) {
        use.names.add(name);
      }

      use.isNamespace ||= entry?.isNamespace === true;
    }
  }
}
