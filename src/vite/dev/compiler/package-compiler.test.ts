import { exchangeHooks, packageCompiler } from "./package-compiler.ts";
import { packageBuildPlugin } from "#src/vite/dev/live/package-build.js";
import { PACKAGE_FOLDERS_VARIABLE } from "#src/vite/hot-swap/package-folders.js";
import { WINDOW_ENVIRONMENT } from "#src/vite/plugins/plugin.js";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, unlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { createServer } from "vite";

const WATCH_READY_MILLISECONDS = 500;
const DEPENDENCY = "node_modules/dependency/index.js";
const BUILD_TIMEOUT_MILLISECONDS = 15_000;

// The compiler's own file never changes here: only one it imports does, which no module of the window is.
const COMPILER = `import { word } from "./word.mjs";
export function winuiSvelte() {
  let root = "";
  return [{
    name: "fixture:compiler",
    configResolved(config) { root = config.root; },
    transform(code, id) {
      return id.endsWith("app.js") ? { code: \`export const said = "\${word} \${root === "" ? "without" : "with"} its config";\`, map: null } : null;
    }
  }];
}
`;

async function startFixture() {
  // The watcher reports long names, and a runner's temp folder is a short one (RUNNER~1)
  const folder = realpathSync.native(mkdtempSync(path.join(tmpdir(), "winui-compiler-")));
  const library = path.join(folder, "library");
  const root = path.join(folder, "app");
  const installed = path.join(root, "node_modules", "fixture-compiler");
  mkdirSync(library);
  mkdirSync(path.dirname(installed), { recursive: true });
  symlinkSync(library, installed, "junction");
  writeFileSync(path.join(library, "package.json"), "{ \"name\": \"fixture-compiler\", \"type\": \"module\", \"exports\": \"./plugin.mjs\" }\n");
  const entry = path.join(library, "plugin.mjs");
  function build(word: string) {
    writeFileSync(path.join(library, "word.mjs"), word);
  }

  build("export const word = \"one\";\n");
  writeFileSync(entry, COMPILER);
  writeFileSync(path.join(root, "app.js"), "export const said = \"\";\n");
  mkdirSync(path.join(root, "node_modules", "dependency"));
  writeFileSync(path.join(root, DEPENDENCY), "export const copy = {};\n");
  // As an app's config does: Node caches the compiler it imports, a restarted server's included
  const configFile = path.join(root, "vite.config.mjs");
  writeFileSync(configFile, "import { winuiSvelte } from \"fixture-compiler\";\nexport default { plugins: [winuiSvelte()] };\n");
  process.env[PACKAGE_FOLDERS_VARIABLE] = library;

  const compiler = packageCompiler({ entry });
  let built = Promise.withResolvers<undefined>();
  const errors: string[] = [];
  const server = await createServer({
    configFile,
    root,
    appType: "custom",
    logLevel: "silent",
    server: {
      middlewareMode: true,
      ws: false
    },
    environments: {
      [WINDOW_ENVIRONMENT]: {}
    },
    plugins: [
      compiler.plugin,
      packageBuildPlugin({
        environment: WINDOW_ENVIRONMENT,
        onBuilt() {
          void compiler.refresh().then(() => built.resolve(undefined));
        },
        onAbandoned() {}
      })
    ]
  });
  server.config.logger.error = line => errors.push(line);
  await new Promise(resolve => setTimeout(resolve, WATCH_READY_MILLISECONDS));
  return {
    server,
    compiler,
    errors,
    build,
    /** Writes the build and waits until the server took it. */
    async rebuild(word: string) {
      built = Promise.withResolvers();
      const giveUp = setTimeout(() => built.reject(new Error("the server never saw the build")), BUILD_TIMEOUT_MILLISECONDS);
      build(word);
      await built.promise;
      clearTimeout(giveUp);
    },
    async compiled() {
      const result = await server.environments[WINDOW_ENVIRONMENT]?.transformRequest("/app.js");
      return /"([^"]*its config)"/u.exec(result?.code ?? "")?.[1];
    },
    async close() {
      await server.close();
      delete process.env[PACKAGE_FOLDERS_VARIABLE];
      unlinkSync(installed);
      rmSync(folder, {
        recursive: true,
        force: true
      });
    }
  };
}

test("a rebuilt compiler compiles the window's modules without a restart, and stays after one", async () => {
  const fixture = await startFixture();
  try {
    assert.equal(await fixture.compiled(), "one with its config");

    await fixture.rebuild("export const word = \"two\";\n");
    assert.equal(await fixture.compiled(), "two with its config");

    // A changed vite.config, .env or dependency does this
    await fixture.server.restart();
    assert.equal(await fixture.compiled(), "two with its config");

    await fixture.rebuild("export const word = \"three\";\n");
    assert.equal(await fixture.compiled(), "three with its config");
  } finally {
    await fixture.close();
  }
});

test("a compiler that does not load leaves the one before it, until a build that does", async () => {
  const fixture = await startFixture();
  try {
    await fixture.rebuild("export const word = ;\n");
    assert.equal(await fixture.compiled(), "one with its config");
    assert.match(fixture.errors.join("\n"), /the rebuilt compiler did not load/u);

    await fixture.rebuild("export const word = \"fixed\";\n");
    assert.equal(await fixture.compiled(), "fixed with its config");
  } finally {
    await fixture.close();
  }
});

test("a dependency keeps its compiled copy, so the window never evaluates it a second time", async () => {
  const fixture = await startFixture();
  try {
    const environment = fixture.server.environments[WINDOW_ENVIRONMENT];
    await environment?.transformRequest(`/${DEPENDENCY}`);
    await fixture.compiled();
    await fixture.rebuild("export const word = \"two\";\n");

    // `cache` is Vite's word for keep it; without a copy it answers `invalidate`
    const kept = await environment?.fetchModule(`/${DEPENDENCY}`, undefined, { cached: true });
    assert.deepEqual(kept, { cache: true });
    assert.equal(await fixture.compiled(), "two with its config");
  } finally {
    await fixture.close();
  }
});

test("a build that left the compiler as it was compiles nothing again", async () => {
  const fixture = await startFixture();
  try {
    await fixture.compiler.refresh();
    await fixture.compiled();
    const graph = fixture.server.environments[WINDOW_ENVIRONMENT]?.moduleGraph;
    const compiled = (await graph?.getModuleByUrl("/app.js"))?.transformResult;
    assert.ok(compiled);

    await fixture.compiler.refresh();
    assert.equal((await graph?.getModuleByUrl("/app.js"))?.transformResult, compiled);
  } finally {
    await fixture.close();
  }
});

test("plugins that share a name exchange hooks in order, and what is new is named", () => {
  const running = [
    {
      name: "swap",
      transform: () => "old window"
    },
    { name: "app" },
    {
      name: "swap",
      transform: () => "old worker"
    }
  ];
  const missed = exchangeHooks({
    running,
    fresh: [
      {
        name: "swap",
        transform: () => "new window"
      },
      {
        name: "swap",
        transform: () => "new worker",
        load: () => null
      },
      { name: "added" }
    ]
  });
  assert.deepEqual(running.map(plugin => plugin.transform?.()), ["new window", undefined, "new worker"]);
  assert.deepEqual(missed, ["swap load", "added"]);
});
