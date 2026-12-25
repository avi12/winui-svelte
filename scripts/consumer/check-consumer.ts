import { ConsumerApp, Runtime } from "./consumer-app.ts";
import { SCENARIOS } from "./scenarios/index.ts";
import type { Scenario } from "./scenarios/scenario.ts";
import { uncommittedFiles } from "#scripts/release/uncommitted.ts";
import { packageManagerInvocation } from "#scripts/package-manager.ts";
import { removeFolder } from "#test/support/remove-folder.ts";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { parseArgs } from "node:util";

// Runs the package as its users do (scenarios/), from its tarball in an app
// of its own, under Node.js and Bun:
//
//   bun run check:consumer
//   bun run check:consumer --tarball=winui-svelte-0.2.1.tgz --runtime=node
//   bun run check:consumer --only=background
//
// With no tarball it builds and packs this checkout, and only as committed:
// code that is here and in no commit makes every local check pass and is in
// no release.

const PACKAGE_ROOT = path.join(import.meta.dirname, "..", "..");
const TARBALL = /^winui-svelte-.*\.tgz$/u;
const MILLISECONDS_PER_SECOND = 1000;
const { values } = parseArgs({
  options: {
    tarball: {
      type: "string"
    },
    runtime: {
      type: "string"
    },
    only: {
      type: "string"
    },
    "working-tree": {
      type: "boolean"
    }
  }
});

function runBun(args: string[]) {
  const invocation = packageManagerInvocation(args);
  if (!invocation) {
    throw new Error("Run this through Bun: bun run check:consumer");
  }

  execFileSync(invocation.command, invocation.args, {
    cwd: PACKAGE_ROOT,
    stdio: ["ignore", "ignore", "inherit"]
  });
}

function pack(folder: string) {
  const uncommitted = values["working-tree"] === true ? [] : uncommittedFiles();
  if (uncommitted.length > 0) {
    throw new Error(`these are in no commit, so no release would have them:\n${uncommitted.join("\n")}\nCommit them, or check the working tree as it is with --working-tree`);
  }

  runBun(["run", "build"]);
  runBun(["pm", "pack", "--destination", folder]);
  const tarball = readdirSync(folder).find(file => TARBALL.test(file));
  if (tarball === undefined) {
    throw new Error("bun pm pack made no tarball");
  }

  return path.join(folder, tarball);
}

// Says how a scenario went, and whether it passed.
async function runScenario({ app, runtime, scenario }: {
  readonly app: ConsumerApp;
  readonly runtime: Runtime;
  readonly scenario: Scenario;
}) {
  const started = performance.now();
  function report(outcome: string) {
    const seconds = ((performance.now() - started) / MILLISECONDS_PER_SECOND).toFixed(1);
    process.stdout.write(`${outcome} (${runtime}, ${seconds} s) ${scenario.name}\n`);
  }

  try {
    await app.reset();
    await scenario.run({
      app,
      runtime
    });
    report("passed");
    return true;
  } catch (error) {
    report("FAILED");
    process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
    return false;
  }
}

async function checkTarball({ tarball, runtimes }: {
  readonly tarball: string;
  readonly runtimes: readonly Runtime[];
}) {
  const app = new ConsumerApp(tarball);
  process.stdout.write(`winui-svelte ${app.version()} in ${app.folder}\n`);
  const { only = "" } = values;
  const scenarios = SCENARIOS.filter(({ name }) => name.includes(only));
  if (scenarios.length === 0) {
    throw new Error(`no scenario has ${JSON.stringify(only)} in its name`);
  }

  const outcomes: boolean[] = [];
  try {
    for (const runtime of runtimes) {
      for (const scenario of scenarios.filter(({ runtimes: supported = Object.values(Runtime) }) => supported.includes(runtime))) {
        const hasPassed = await runScenario({
          app,
          runtime,
          scenario
        });
        outcomes.push(hasPassed);
      }
    }
  } finally {
    await app.remove();
  }

  return outcomes.every(Boolean);
}

async function main() {
  const runtimes = Object.values(Runtime).filter(runtime => values.runtime === undefined || values.runtime === runtime);
  if (runtimes.length === 0) {
    throw new Error(`--runtime is ${Object.values(Runtime).join(" or ")}`);
  }

  const packFolder = mkdtempSync(path.join(tmpdir(), "winui-pack-"));
  try {
    return await checkTarball({
      tarball: values.tarball === undefined ? pack(packFolder) : path.resolve(values.tarball),
      runtimes
    });
  } finally {
    await removeFolder(packFolder);
  }
}

process.exitCode = await main() ? 0 : 1;
