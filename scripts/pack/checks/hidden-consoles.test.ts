import assert from "node:assert/strict";
import { globSync, readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import typescript from "typescript";

// An app has no console of its own, so Windows gives each console program it
// starts a new one that flashes on the desktop, unless the start hides it.
// Every start in the package therefore passes `windowsHide`, or is listed here
// with the reason no console can show. A detached start counts as one that hides
// nothing: it has no console, so a console program it starts shows its own.

const PROJECT_ROOT = path.join(import.meta.dirname, "..", "..", "..");
const CHILD_PROCESS = "node:child_process";
const STARTS = new Set(["spawn", "spawnSync", "execFile", "execFileSync", "exec", "execSync"]);
const WITHOUT_CONSOLE: Readonly<Record<string, string>> = {
  "src/app/instance/activate.ts": "starts the app again, which is no console program",
  "src/app/restart/relaunch.ts": "starts the app again, and hiding would hide its first window",
  "src/cli/run.ts": "the dev run's background shares the terminal the command was typed in",
  "src/data-transfer/services/launcher.ts": "explorer.exe is no console program",
  "src/dev/workers/spawn.ts": "the caller's own spawn options, handed on as they are",
  "src/updater/updater.ts": "starts the new version, and hiding would hide its first window",
  "src/vite/entrypoints/tray-dev/plugin.ts": "a dev run's tray, which starts no console program"
};

/** Every node of a file, parents first. */
function nodesOf(source: typescript.SourceFile) {
  const nodes: typescript.Node[] = [];
  function visit(node: typescript.Node) {
    nodes.push(node);
    typescript.forEachChild(node, visit);
  }

  visit(source);
  return nodes;
}

/** The names a file calls the process starters by. */
function starterNames(nodes: readonly typescript.Node[]) {
  return new Set(
    nodes.filter(typescript.isImportDeclaration)
      .filter(({ moduleSpecifier }) => typescript.isStringLiteral(moduleSpecifier) && moduleSpecifier.text === CHILD_PROCESS)
      .map(({ importClause }) => importClause?.namedBindings)
      .flatMap(bindings => bindings !== undefined && typescript.isNamedImports(bindings) ? [...bindings.elements] : [])
      .filter(({ name, propertyName }) => STARTS.has((propertyName ?? name).text))
      .map(({ name }) => name.text)
  );
}

/** The lines of a file that start a process without hiding its console. */
function shownStarts(source: typescript.SourceFile) {
  const nodes = nodesOf(source);
  const names = starterNames(nodes);
  function isPromised(node: typescript.Node | undefined) {
    return node !== undefined && typescript.isCallExpression(node) && node.expression.getText(source) === "promisify" && node.arguments.some(argument => names.has(argument.getText(source)));
  }

  // const run = promisify(execFile)
  const promised = nodes.filter(typescript.isVariableDeclaration).filter(({ initializer }) => isPromised(initializer));
  const callable = new Set([...names, ...promised.map(({ name }) => name.getText(source))]);
  return nodes.filter(typescript.isCallExpression)
    .filter(({ expression }) => callable.has(expression.getText(source)) || isPromised(expression))
    .filter(call => {
      const options = call.arguments.map(argument => argument.getText(source)).join(" ");
      return !options.includes("windowsHide") || options.includes("detached");
    })
    .map(call => source.getLineAndCharacterOfPosition(call.getStart(source)).line + 1);
}

test("every process the package starts hides its console, or says why none can show", () => {
  const files = globSync("src/**/*.ts", {
    cwd: PROJECT_ROOT,
    exclude: ["**/*.test.ts", "**/test-support/**", "src/components/generated/**"]
  }).map(file => file.replaceAll(path.sep, "/"));
  const shown = files.flatMap(file => {
    const text = readFileSync(path.join(PROJECT_ROOT, file), "utf8");
    const isStarter = text.includes(CHILD_PROCESS);
    return isStarter ? shownStarts(typescript.createSourceFile(file, text, typescript.ScriptTarget.Latest)).map(line => ({
      file,
      line
    })) : [];
  });

  const unexplained = shown.filter(({ file }) => !(file in WITHOUT_CONSOLE)).map(({ file, line }) => `${file}:${line}`);
  assert.deepEqual(unexplained, []);
  const explained = Object.keys(WITHOUT_CONSOLE).filter(file => shown.some(start => start.file === file));
  assert.deepEqual(explained, Object.keys(WITHOUT_CONSOLE), "a listed file that no longer needs it leaves the list");
});
