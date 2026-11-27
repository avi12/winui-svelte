// The part of Bun's `Bun` global the package calls, which only exists under Bun.
// The key is Bun's own name for its transpiler class.
type TranspilerConstructor = Record<"Transpiler", new (options: {
  readonly loader: "ts";
  readonly deadCodeElimination: boolean;
  readonly trimUnusedImports: boolean;
}) => {
  transformSync(source: string): string;
}>;

// The part of `bun:ffi` the package calls.
interface BunFfiSignature {
  readonly args: readonly string[];
  readonly returns: string;
}

interface BunFfiLibrary<Name extends string> {
  readonly symbols: Record<Name, (...values: (number | bigint | null)[]) => number | bigint>;
  close(): void;
}

interface BunFfi {
  dlopen<Name extends string>(library: string, symbols: Record<Name, BunFfiSignature>): BunFfiLibrary<Name>;
  cc<Name extends string>(options: {
    readonly source: string;
    readonly symbols: Record<Name, BunFfiSignature>;
  }): BunFfiLibrary<Name>;
  ptr(view: Uint8Array): number;
  readonly read: {
    u64(address: number, offset: number): bigint;
  };
}

declare namespace NodeJS {
  interface Process {
    getBuiltinModule(id: "bun:ffi"): BunFfi;
  }
}

declare const Bun: TranspilerConstructor & {
  readonly isStandaloneExecutable: boolean;
  plugin(options: {
    readonly name: string;
    setup(build: {
      onLoad(constraints: { readonly filter: RegExp }, load: (loaded: { readonly path: string }) => {
        readonly contents: string;
        readonly loader: "js";
      }): void;
    }): void;
  }): void;
};
