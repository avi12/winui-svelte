/** A failure to use .NET from the XAML thread. */
export class DotnetError extends Error {
  override readonly name: string = "DotnetError";
}

/** The optional peer dependency `node-api-dotnet` is not installed. */
export class DotnetPackageMissing extends DotnetError {
  override readonly name = "DotnetPackageMissing";
}

/** The .NET runtime could not be started: it is not installed, or not in the version asked for. */
export class DotnetRuntimeMissing extends DotnetError {
  override readonly name = "DotnetRuntimeMissing";
}

/** The process is one .NET must not be loaded into. */
export class DotnetUnsupportedHost extends DotnetError {
  override readonly name = "DotnetUnsupportedHost";
}

/** The host assembly, or what it returned, does not match the contract. */
export class DotnetContractMismatch extends DotnetError {
  override readonly name = "DotnetContractMismatch";
}

/** `loadDotnet` was called after the Application was made, which can no longer learn the libraries' XAML types. */
export class DotnetLoadedTooLate extends DotnetError {
  override readonly name = "DotnetLoadedTooLate";
}
