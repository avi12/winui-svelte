import { IMPORTER_FILE, stubSource } from "./stub.ts";
import assert from "node:assert/strict";
import path from "node:path";
import { test } from "node:test";
import { pathToFileURL } from "node:url";
import { runInNewContext } from "node:vm";

const FOLDER = String.raw`C:\Program Files\My App`;
const EXECUTABLE = path.join(FOLDER, "my-app.exe");
const ORIGIN = "chrome-extension://abcdefghijklmnop/";

const source = stubSource({
  entry: "main",
  hostModes: [{
    argumentPrefix: "chrome-extension://",
    entry: "host"
  }],
  entryFiles: ["main.js", "window.js", "host.js"]
});

// Runs the script as Node runs an embedded one: no file of its own, and `argv` with the executable twice.
function runStub(userArguments: string[]) {
  const imported: string[] = [];
  const argv = [EXECUTABLE, EXECUTABLE, ...userArguments];
  const modules: Record<string, unknown> = {
    "node:fs": {
       realpathSync: (file: string) => file 
    },
    "node:module": {
      createRequire(from: string) {
        assert.equal(from, EXECUTABLE);
        return (name: string) => {
          assert.equal(name, `./${IMPORTER_FILE}`);
          return (url: string) => imported.push(url);
        };
      }
    },
    "node:path": path,
    "node:url": {
       pathToFileURL 
    }
  };
  runInNewContext(source, {
    process: {
      execPath: EXECUTABLE,
      argv
    },
    require: (name: string) => modules[name]
  });
  return {
    imported,
    argv
  };
}

function urlOf(file: string) {
  return pathToFileURL(path.join(FOLDER, file)).href;
}

test("with no argument the app's entry runs, from the executable's folder", () => {
  assert.deepEqual(runStub([]).imported, [urlOf("main.js")]);
});

test("an argument of the app's own reaches its entry", () => {
  const { imported, argv } = runStub(["my-app://open", "--quiet"]);
  assert.deepEqual(imported, [urlOf("main.js")]);
  assert.deepEqual(argv.slice(2), ["my-app://open", "--quiet"]);
});

test("a browser's origin runs the host entry alone, which gets the origin", () => {
  const { imported, argv } = runStub([ORIGIN, "--parent-window=0"]);
  assert.deepEqual(imported, [urlOf("host.js")]);
  assert.deepEqual(argv.slice(2), [ORIGIN, "--parent-window=0"]);
});

test("the prefix counts at the start only", () => {
  assert.deepEqual(runStub([`--from=${ORIGIN}`]).imported, [urlOf("main.js")]);
});

for (const argument of [path.join(FOLDER, "window.js"), path.join(FOLDER, "window.js").toUpperCase(), "window.js"]) {
  test(`the built file ${argument} runs as it does under node.exe`, () => {
    const { imported, argv } = runStub([argument, "--flag"]);
    assert.deepEqual(imported, [urlOf("window.js")]);
    assert.deepEqual([...argv], [EXECUTABLE, path.join(FOLDER, "window.js"), "--flag"]);
  });
}

test("a script that is not one of the built files does not run", () => {
  assert.deepEqual(runStub([String.raw`C:\elsewhere\window.js`]).imported, [urlOf("main.js")]);
});
