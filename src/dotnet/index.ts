import { elementPointers, installDotnetApplication } from "#src/dotnet/host/application.js";
import { createDotnetLibraries, publishDotnetLibraries } from "#src/dotnet/loading/libraries.js";
import { assertInstalled, loadDotnetHost, processEnvironment } from "#src/dotnet/loading/load.js";

export type { DotnetDescription } from "#src/dotnet/host/contract.js";
export {
  DotnetContractMismatch,
  DotnetError,
  DotnetLoadedTooLate,
  DotnetPackageMissing,
  DotnetRuntimeMissing,
  DotnetUnsupportedHost
} from "#src/dotnet/loading/errors.js";
export type { DotnetEventArguments } from "#src/dotnet/host/events.js";
export type { DotnetValue } from "#src/dotnet/loading/libraries.js";

/** Where the C# host is, and which .NET to run it on. */
export interface LoadDotnetOptions {
  /** The absolute path of the host assembly. */
  readonly hostAssembly: string;
  /** The least .NET version, as `node-api-dotnet` names it; `net10.0` when omitted. */
  readonly targetFramework?: string;
  /**
   * A folder made by `bundleDotnetRuntime` (`winui-svelte/dotnet/generate`): the app's own .NET,
   * used in place of an installed one; set before the first load.
   */
  readonly runtimeFolder?: string;
  /** A PRI file to resolve XAML resources from, in place of the default. */
  readonly resourcePriPath?: string;
}

/**
 * Starts .NET on the XAML thread. Call it once, before `runWindow`, after the
 * main thread has called `armDotnetExit()`.
 */
export async function loadDotnet({ hostAssembly, targetFramework, runtimeFolder, resourcePriPath }: LoadDotnetOptions) {
  const host = await loadDotnetHost({
    hostAssembly,
    targetFramework,
    runtimeFolder,
    environment: processEnvironment
  });
  assertInstalled(
    installDotnetApplication({
    createProviderAddress: () => host.CreateMetadataProvider(),
    resourcePriPath
  })
  );
  const libraries = createDotnetLibraries({
    host,
    pointers: elementPointers
  });
  publishDotnetLibraries(libraries);
  return libraries;
}
