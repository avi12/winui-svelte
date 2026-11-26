// The part of Bun's `Bun` global the package calls, which only exists under Bun.
// The key is Bun's own name for its transpiler class.
type TranspilerConstructor = Record<"Transpiler", new (options: {
  readonly loader: "ts";
  readonly deadCodeElimination: boolean;
  readonly trimUnusedImports: boolean;
}) => {
  transformSync(source: string): string;
}>;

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
