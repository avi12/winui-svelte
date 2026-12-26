import path from "node:path";

// A C# build that arrives before any code asked for its library has nothing to
// replace: no control of it exists. The build is kept by file name, and the
// first load of that library takes it in place of the file the app named.
const REGISTRY = Symbol.for("winui-svelte.dev.late-libraries");

function registryOf() {
  const holder: typeof globalThis & { [REGISTRY]?: Map<string, string> } = globalThis;
  holder[REGISTRY] ??= new Map<string, string>();
  return holder[REGISTRY];
}

function keyOf(file: string) {
  return path.basename(file).toLowerCase();
}

/** Keeps a build no loaded library replaced, for the first load of the library of that file name. */
export function keepLateBuild(builtPath: string) {
  registryOf().set(keyOf(builtPath), builtPath);
}

/** The assembly to load for `assemblyPath`: the latest build kept for its file name, else the path itself. */
export function assemblyToLoad(assemblyPath: string) {
  return registryOf().get(keyOf(assemblyPath)) ?? assemblyPath;
}

/** What the log says of a rebuilt library, whether a loaded one was replaced or the build waits for the first load. */
export function rebuildLine({ file, isReplaced }: {
  readonly file: string;
  readonly isReplaced: boolean;
}) {
  const outcome = isReplaced ? "its controls are made again" : "no loaded library has that name, so the build is kept and the library loads from it the first time the app uses it";
  return `${file} was rebuilt: ${outcome}`;
}
