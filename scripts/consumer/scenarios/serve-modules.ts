import type { Scenario } from "./scenario.ts";

// What runs in a build, an editor or the host's own process, never in a window
const TOOLING_EXPORT = /^\.\/(?:compile|config|css\/sheet-module|css\/vite|dev|dotnet|preprocess|runner|stylelint|testing|vite)(?:\/|$)/u;
const SCRIPT_EXPORT = /^\.(?:\/[^.*]+)?$/u;
const EVERYTHING_FILE = "everything.ts";
const SERVE_SCRIPT = `import { startModuleServer, WINDOW_ENVIRONMENT } from "winui-svelte/vite";

const server = await startModuleServer({ root: import.meta.dirname });
const environment = server.environments[WINDOW_ENVIRONMENT];
const importers = new Map([["/${EVERYTHING_FILE}", undefined]]);
for (const [url, importer] of importers) {
  try {
    const fetched = await environment.fetchModule(url, importer);
    const compiled = "id" in fetched ? environment.moduleGraph.getModuleById(fetched.id).transformResult : null;
    for (const imported of [...compiled?.deps ?? [], ...compiled?.dynamicDeps ?? []]) {
      if (!importers.has(imported)) {
        importers.set(imported, fetched.id);
      }
    }
  } catch {
    process.exitCode = 1;
  }
}

console.log("served", importers.size);
await server.close();
process.exit();
`;

/** Every module of the package a window can import. */
export const everyModule: Scenario = {
  name: "the dev server serves every module a window can import from the package",
  async run({ app, runtime }) {
    const windowExports = app.packageExports().filter(name => SCRIPT_EXPORT.test(name) && !TOOLING_EXPORT.test(name));
    app.write({
      file: EVERYTHING_FILE,
      text: windowExports.map((name, i) => `export * as part${i} from "${name.replace(".", "winui-svelte")}";\n`).join("")
    });
    app.write({
      file: "serve.ts",
      text: SERVE_SCRIPT
    });
    app.run({
      runtime,
      file: "serve.ts"
    });
  }
};
