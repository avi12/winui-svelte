import { PACKAGE_FOLDERS_VARIABLE } from "#src/vite/hot-swap/package-folders.js";
import { duplicateModules } from "#src/vite/dev/swap/recovery.js";
import { startSwapHarnessWith } from "#test/support/swap-harness.ts";
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import path from "node:path";
import { after, before, test } from "node:test";
import type { Plugin } from "vite";

// A thread whose modules no longer agree rebuilds its module graph in place:
// after a swap that throws inside the hot swap runtime, a rebuild of the
// package that changed the runtime, and a file loaded as two modules, the
// state the modules hold is kept and the next save of an app module applies.

const RUNTIME_FILE = path.join(import.meta.dirname, "..", "..", "hot-swap", "runtime.ts").replaceAll(path.sep, "/");
const heardSwaps: string[] = [];
const REBUILT = /the module graph was rebuilt in place/u;
let runtimeTail: string | undefined;
let harness: Awaited<ReturnType<typeof startSwapHarnessWith>> | null = null;

function active() {
  assert.ok(harness !== null);
  return harness;
}

// What the runtime is served with: its own code, and `runtimeTail` after it.
const runtimePlugin: Plugin = {
  name: "test:runtime-tail",
  transform(code, id) {
    const isRuntime = id.replaceAll(path.sep, "/") === RUNTIME_FILE && runtimeTail !== undefined;
    return isRuntime ? `${code}\n${runtimeTail}\n` : null;
  }
};

// Has the server compile a file again when it is next asked for it
function forgetCompiled(file: string) {
  for (const environment of Object.values(active().server.environments)) {
    for (const node of environment.moduleGraph.getModulesByFile(file.replaceAll(path.sep, "/")) ?? []) {
      environment.moduleGraph.invalidateModule(node);
    }
  }
}

// The server compiles the runtime again, as a rebuild of the package makes it.
function rebuildRuntime(tail: string | undefined) {
  runtimeTail = tail;
  forgetCompiled(RUNTIME_FILE);
}

function runtimeUrl() {
  const [node] = active().runner.evaluatedModules.getModulesByFile(RUNTIME_FILE) ?? [];
  assert.ok(node !== undefined);
  return node.url;
}

const CONTEXT_CODE = "export let context;\nexport function setContext(value) { context = value; }\nexport function requireContext() { if (!context) { throw new Error(\"not installed\"); } return context; }\n";

interface App {
  readonly label: () => string;
  readonly animate: () => object;
  readonly install: (value: object) => void;
}

// A package (built into `lib`, not `dist`, which the dev server does not watch
// under the app's root; its sources in `src`) whose `context` holds
// installed state, as the animations context does, and an app on it.
async function startApp(name: string) {
  const dist = path.join(active().root, name, "lib");
  mkdirSync(dist, { recursive: true });
  mkdirSync(path.join(active().root, name, "src"), { recursive: true });
  process.env[PACKAGE_FOLDERS_VARIABLE] = dist;
  active().write({
    name: `${name}/lib/context.js`,
    code: CONTEXT_CODE
  });
  active().write({
    name: `${name}/src/context.ts`,
    code: CONTEXT_CODE
  });
  active().write({
    name: `${name}/lib/animate.js`,
    code: "import { requireContext } from \"./context.js\";\nexport function animate() { return requireContext(); }\n"
  });
  const appCode = (word: string) => `import { animate } from "./${name}/lib/animate.js";\nimport { setContext } from "./${name}/lib/context.js";\nexport function label() { return "${word}"; }\nexport { animate };\nexport function install(value) { setContext(value); }\nimport.meta.hot?.on("winui:swapped", ({ files }) => globalThis.heardSwaps.push(...files));\n`;
  const file = active().write({
    name: `${name}-app.js`,
    code: appCode("one")
  });
  const app = await active().runner.import<App>(file);
  const context = { isInstalled: true };
  app.install(context);
  await active().settle();
  return {
    app,
    context,
    async save(word: string) {
      await active().edit({
        file,
        code: appCode(word)
      });
    }
  };
}

before(async () => {
  Object.assign(globalThis, { heardSwaps });
  harness = await startSwapHarnessWith({
    name: "recovery",
    config: {
      plugins: [runtimePlugin]
    }
  });
  await active().settle();
});

after(async () => {
  await harness?.close();
});

test("a swap that throws inside the hot swap runtime rebuilds the graph, and the next save applies with the state kept", async () => {
  const { app, context, save } = await startApp("throwing");
  const previous = active().runner;
  active().lines.length = 0;
  const rebuilt = active().logged(REBUILT);

  rebuildRuntime("throw new Error(\"the runtime broke\");");
  const failure = await active().runner.evaluateAgain(runtimeUrl());
  rebuildRuntime(undefined);
  assert.ok(failure instanceof Error);
  await rebuilt;
  await save("two");

  assert.notEqual(active().runner, previous);
  assert.equal(app.label(), "two");
  assert.equal(app.animate(), context);
});

test("a rebuild of the package that changed the runtime rebuilds the graph, and the next save applies with the state kept", async () => {
  const { app, context, save } = await startApp("rebuilt");
  const previous = active().runner;
  active().lines.length = 0;
  const rebuilt = active().logged(REBUILT);

  rebuildRuntime("export const rebuiltAt = 1;");
  await active().revalidate();
  await rebuilt;
  await save("three");

  assert.notEqual(active().runner, previous);
  assert.equal(app.label(), "three");
  assert.equal(app.animate(), context);
});

test("a file loaded as two modules rebuilds the graph from one copy, keeping the installed one", async () => {
  const { app, context, save } = await startApp("duplicated");
  const copy = path.join(active().root, "duplicated", "src", "context.ts");
  await active().runner.import(copy);
  assert.notDeepEqual(duplicateModules(active().runner), []);
  active().lines.length = 0;
  const rebuilt = active().logged(REBUILT);

  await save("four");
  await rebuilt;
  await save("five");

  assert.deepEqual(duplicateModules(active().runner), []);
  assert.equal(app.label(), "five");
  assert.equal(app.animate(), context);
});

test("a save that a revalidation takes while it rebuilds the graph is reported once it applied", async () => {
  const { app, context, save } = await startApp("revalidated");
  await active().runner.import(path.join(active().root, "revalidated", "src", "context.ts"));
  assert.notDeepEqual(duplicateModules(active().runner), []);

  heardSwaps.length = 0;
  const saved = save("seven");
  const file = path.join(active().root, "revalidated-app.js");
  forgetCompiled(file);
  await Promise.all([saved, active().revalidate()]);

  assert.deepEqual(duplicateModules(active().runner), []);
  assert.equal(app.label(), "seven");
  assert.equal(app.animate(), context);
  assert.ok(heardSwaps.includes(file), "the app's own listener hears of it too");
});

test("a rebuild of the package with a half written file in it is taken once finished, from one copy", async () => {
  const { app, context, save } = await startApp("halfway");
  active().lines.length = 0;
  const swapped = active().logged(/swapped|hot updated/u);

  active().write({
    name: "halfway/lib/animate.js",
    code: "import { requireContext } from \"../src/context.ts\";\nexport function animate() { return requireContext(); }\n"
  });
  active().write({
    name: "halfway/lib/animate.js",
    code: "import { requireContext } from \"./context.js\";\nexport function animate() { return requireContext(); }\nexport const build = 2;\n"
  });
  await swapped;
  await save("six");

  assert.deepEqual(duplicateModules(active().runner), []);
  assert.equal(app.animate(), context);
  assert.equal(app.label(), "six");
});
