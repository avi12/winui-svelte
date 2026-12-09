import { DOTNET_HOST_CLASS } from "#src/dotnet/host/contract.js";
import type { DotnetHost } from "#src/dotnet/host/contract.js";
import {
  DotnetContractMismatch,
  DotnetLoadedTooLate,
  DotnetPackageMissing,
  DotnetRuntimeMissing,
  DotnetUnsupportedHost
} from "#src/dotnet/loading/errors.js";
import { assertDotnetExitArmed } from "#src/dotnet/host/exit.js";
import { read } from "#src/renderer/host/values/reflect.js";
import { z } from "zod";

// The package's name is built at run time: it is an optional peer, which
// neither the type check nor a bundler may require.
const RUNTIME_PACKAGE = "node-api-dotnet";
const DEFAULT_TARGET_FRAMEWORK = "net10.0";
const DOTNET_ROOT_VARIABLE = "DOTNET_ROOT";
const MISSING_MODULE_CODES = new Set(["ERR_MODULE_NOT_FOUND", "MODULE_NOT_FOUND"]);

// A record, so a method added to the contract fails to compile until listed.
const HOST_METHODS: Record<keyof DotnetHost, true> = {
  CreateMetadataProvider: true,
  LoadLibrary: true,
  Describe: true,
  Create: true,
  SetProperty: true,
  SetElement: true,
  Subscribe: true,
  Unsubscribe: true,
  SetPanelLayout: true,
  SetRepeaterLayout: true,
  ReplaceLibrary: true
};

function hasMember({ value, name }: {
  readonly value: unknown;
  readonly name: string;
}) {
  if (!(value instanceof Object)) {
    return false;
  }

  return typeof read(value, name) === "function";
}

// The checked objects are kept as they are (z.custom): .NET's proxies must stay the receivers of their calls.
const runtimeSchema = z.custom<{ load(assemblyPath: string): void }>(value => hasMember({
  value,
  name: "load"
}));
const hostSchema = z.custom<DotnetHost>(value => Object.keys(HOST_METHODS).every(name => hasMember({
  value,
  name
})));
const moduleSchema = z.object({ default: runtimeSchema });

/** What loading touches outside itself; a test replaces it. */
export interface DotnetEnvironment {
  readonly versions: Readonly<Record<string, string | undefined>>;
  readonly variables: Record<string, string | undefined>;
  assertArmed(): void;
  importModule(specifier: string): Promise<unknown>;
}

/** The process as it is. */
export const processEnvironment: DotnetEnvironment = {
  versions: process.versions,
  variables: process.env,
  assertArmed: assertDotnetExitArmed,
  importModule: specifier => import(/* @vite-ignore */ specifier)
};

function isMissingPackage(error: unknown) {
  return error instanceof Error && "code" in error && MISSING_MODULE_CODES.has(String(error.code))
    && error.message.includes(RUNTIME_PACKAGE);
}

async function startRuntime({ targetFramework, environment }: {
  readonly targetFramework: string;
  readonly environment: DotnetEnvironment;
}) {
  let loaded: unknown;
  try {
    loaded = await environment.importModule(`${RUNTIME_PACKAGE}/${targetFramework}`);
  } catch (error) {
    if (isMissingPackage(error)) {
      throw new DotnetPackageMissing(`Add ${RUNTIME_PACKAGE} to the app's dependencies`, { cause: error });
    }

    throw new DotnetRuntimeMissing(`Could not start .NET (${targetFramework}): is the runtime installed?`, {
      cause: error
    });
  }

  const parsed = moduleSchema.safeParse(loaded);
  if (!parsed.success) {
    throw new DotnetContractMismatch(`${RUNTIME_PACKAGE} has no load function`, { cause: parsed.error });
  }

  return parsed.data.default;
}

/** Starts .NET in this process and returns the C# host of `hostAssembly`. */
export async function loadDotnetHost({ hostAssembly, targetFramework = DEFAULT_TARGET_FRAMEWORK, runtimeFolder, environment }: {
  readonly hostAssembly: string;
  readonly runtimeFolder?: string | undefined;
  readonly targetFramework?: string | undefined;
  readonly environment: DotnetEnvironment;
}) {
  environment.assertArmed();
  // The CLR makes the process end by TerminateProcess: Electron's, or the host of a Tauri app, is not ours to end.
  const isForeignHost = environment.versions["electron"] !== undefined;
  if (isForeignHost) {
    throw new DotnetUnsupportedHost(".NET cannot run inside Electron: run the window in a Node.js process of its own");
  }

  if (runtimeFolder !== undefined) {
    // hostfxr looks here before the machine's install, so the app's own runtime wins
    environment.variables[DOTNET_ROOT_VARIABLE] = runtimeFolder;
  }

  const runtime = await startRuntime({
    targetFramework,
    environment
  });
  runtime.load(hostAssembly);
  let hostClass: unknown = runtime;
  for (const segment of DOTNET_HOST_CLASS.split(".")) {
    hostClass = hostClass instanceof Object ? read(hostClass, segment) : undefined;
  }

  const parsed = hostSchema.safeParse(hostClass);
  if (!parsed.success) {
    throw new DotnetContractMismatch(`${hostAssembly} has no ${DOTNET_HOST_CLASS} matching the contract`);
  }

  return parsed.data;
}

/** Throws the error for an Application that was made before `loadDotnet`. */
export function assertInstalled(isInstalled: boolean) {
  if (!isInstalled) {
    throw new DotnetLoadedTooLate("Call loadDotnet() before runWindow()");
  }
}
