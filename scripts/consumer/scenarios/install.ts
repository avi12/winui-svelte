import type { ConsumerApp } from "#scripts/consumer/consumer-app.ts";
import { Runtime } from "#scripts/consumer/consumer-app.ts";
import { editTarball } from "#scripts/consumer/edit-tarball.ts";
import { packageManagerInvocation } from "#scripts/package-manager.ts";
import { removeFolder } from "#test/support/remove-folder.ts";
import type { DevProcess } from "./dev-run.ts";
import { startDev } from "./dev-run.ts";
import { helloFile } from "./hello.ts";
import { APP, WINUI_DEV_FILES } from "./install-app.ts";
import { LABEL_FILE, labelModule } from "./label.ts";
import type { Scenario } from "./scenario.ts";
import { execFile } from "node:child_process";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { promisify } from "node:util";
import { z } from "zod";

// A dependency installed while the window is open: real packages, by the
// package manager itself, since what goes wrong (a swap of half an install, a
// second copy of the package, a dead window) needs the files to arrive as they
// do for a user.

const DEPENDENCIES_FOLDER = "node_modules";
const INSTALL_TIMEOUT_MILLISECONDS = 300_000;
// For the watcher to see the files the app loaded, and the copies of the held packages to be made
const SETTLE_MILLISECONDS = 8000;
// Longer than the dev run waits for an install to be whole, so that a second report would be seen
const AFTER_MILLISECONDS = 10_000;
// A function of the package that the window calls, and what the other version of the package returns there
const PACKAGE_MODULE = "dist/dev/workers/dev-entries.js";
const FUNCTION_RESULT = "return environment[DEV_ENTRIES_ENV] !== undefined;";
const NEW_RESULT = "return \"new\";".padEnd(FUNCTION_RESULT.length);
const NEW_VERSION = "9.9.9";
const PACKED_FOLDER = "package";

const COUNT_LINE = /window \d+ born [\d.]+ count \d+/gu;
const WINDOW_SWAP = /\[vite\] swapped \d+ modules?/gu;
const HELD_LINE = /\S+ \S+ goes on running, though [^\n]*/gu;

/** How the app opens its window. */
const Host = {
  /** \`winui dev\`, whose background starts the window's process. */
  WINUI_DEV: "winui dev",
  /** The app's own file, with \`startDev\`. */
  START_DEV: "startDev"
} as const;
type Host = typeof Host[keyof typeof Host];

const manifestSchema = z.looseObject({
  version: z.string()
});

function packageFolder({ app, name }: {
  readonly app: ConsumerApp;
  readonly name: string;
}) {
  return path.join(app.folder, DEPENDENCIES_FOLDER, name);
}

function versionOf(options: {
  readonly app: ConsumerApp;
  readonly name: string;
}) {
  return manifestSchema.parse(JSON.parse(readFileSync(path.join(packageFolder(options), "package.json"), "utf8"))).version;
}

const runFile = promisify(execFile);

// Beside a running app: its output is read meanwhile
async function add({ app, specifiers }: {
  readonly app: ConsumerApp;
  readonly specifiers: readonly string[];
}) {
  const invocation = packageManagerInvocation(["add", ...specifiers]);
  if (!invocation) {
    throw new Error("Run this through Bun: bun run check:consumer");
  }

  await runFile(invocation.command, invocation.args, {
    cwd: app.folder,
    timeout: INSTALL_TIMEOUT_MILLISECONDS,
    windowsHide: true
  });
}

/** The tarball the package was installed from, which the lockfile names. */
function installedTarball(app: ConsumerApp) {
  const tarball = /"winui-svelte@(?<file>[^"]+\.tgz)"/u.exec(app.read("bun.lock"))?.groups?.["file"];
  if (tarball === undefined) {
    throw new Error("bun.lock names no tarball of the package");
  }

  return path.resolve(app.folder, tarball);
}

/** Another version of the package in `folder`, whose function returns something else. */
function packOther({ current, folder }: {
  readonly current: string;
  readonly folder: string;
}) {
  const other = path.join(folder, "other.tgz");
  editTarball({
    source: current,
    target: other,
    edits: new Map([
      [`${PACKED_FOLDER}/${PACKAGE_MODULE}`, text => text.replace(FUNCTION_RESULT, NEW_RESULT)],
      [`${PACKED_FOLDER}/package.json`, text => text.replace(/"version": "[^"]+"/u, `"version": "${NEW_VERSION}"`)],
      [`${PACKED_FOLDER}/dist/build-manifest.json`, text => text.replace(/"version":"[^"]+"/u, `"version":"${NEW_VERSION}"`)]
    ])
  });
  return other;
}

/** What a window has done so far, by the lines it printed. */
function windowOf(output: DevProcess) {
  const lines = output.matches(COUNT_LINE).map(line => {
    const [, processId = "", , born = "", , count = ""] = line.split(" ");
    return {
      identity: `${processId} ${born}`,
      count: Number(count)
    };
  });
  return {
    identities: new Set(lines.map(({ identity }) => identity)),
    count: lines.at(-1)?.count ?? 0
  };
}

function expect({ isTrue, otherwise }: {
  readonly isTrue: boolean;
  readonly otherwise: string;
}) {
  if (!isTrue) {
    throw new Error(otherwise);
  }
}

/** The window's process and its component are the first ones, and its state went on. */
function expectSameWindow({ output, countBefore }: {
  readonly output: DevProcess;
  readonly countBefore: number;
}) {
  const { identities, count } = windowOf(output);
  expect({
    isTrue: identities.size === 1,
    otherwise: `the counter began again: ${[...identities].join(" | ")}`
  });
  expect({
    isTrue: count > countBefore,
    otherwise: `the counter stopped at ${count}`
  });
}

/** A later save still reaches the window, and the control still shows the state. */
async function expectFollows({ app, output }: {
  readonly app: ConsumerApp;
  readonly output: DevProcess;
}) {
  app.write({
    file: LABEL_FILE,
    text: labelModule("later")
  });
  await output.shows(/label later/u);
  const [last = ""] = output.matches(/count \d+ shown count \d+ package \S+ label later/gu).slice(-1);
  const [, count, , , shown] = last.split(" ");
  expect({
    isTrue: Math.abs(Number(count) - Number(shown)) <= 1,
    otherwise: `the screen no longer follows the state: ${last}`
  });
}

function start({ app, runtime, host }: {
  readonly app: ConsumerApp;
  readonly runtime: Runtime;
  readonly host: Host;
}) {
  const files = {
    "App.svelte": APP,
    [LABEL_FILE]: labelModule("first")
  };
  if (host === Host.WINUI_DEV) {
    return startDev({
      app,
      runtime,
      files: {
        ...files,
        ...WINUI_DEV_FILES
      }
    });
  }

  for (const [file, text] of Object.entries({
    ...files,
    "vite.config.ts": helloFile("vite.config.ts"),
    "main.ts": helloFile("main.ts")
  })) {
    app.write({
      file,
      text
    });
  }

  return app.start({
    runtime,
    file: "main.ts"
  });
}

/** What is installed while the window is open, and what must be true once it is. */
interface InstallCase {
  readonly name: string;
  readonly host: Host;
  /** Installed before the app starts, beside the package. */
  readonly before?: readonly string[];
  /** Whether the app starts with the package linked to a checkout. */
  readonly isLinked?: boolean;
  /** What the package manager is asked for meanwhile; `otherPackage` is the tarball of the other version. */
  readonly install: (otherPackage: string) => string;
  readonly expected: (output: DevProcess) => Promise<void> | void;
}

function installScenario({ name, host, before = [], isLinked = false, install, expected }: InstallCase) {
  const scenario: Scenario = {
    name: `${name} (${host})`,
    // Under Bun the entries of `winui dev` run their bundles, which this app has not built
    runtimes: host === Host.WINUI_DEV ? [Runtime.NODE] : [Runtime.NODE, Runtime.BUN],
    async run({ app, runtime }) {
      const folder = mkdtempSync(path.join(tmpdir(), "winui-install-"));
      const current = installedTarball(app);
      const other = packOther({
        current,
        folder
      });
      const first = ["svelte", "vite"].map(dependency => `${dependency}@${versionOf({
        app,
        name: dependency
      })}`);
      await add({
        app,
        specifiers: [current, ...before]
      });
      const link = isLinked ? await app.linkPackage() : undefined;
      const output = start({
        app,
        runtime,
        host
      });
      try {
        await output.shows(/window \d+ born/u);
        await sleep(SETTLE_MILLISECONDS);
        const countBefore = windowOf(output).count;
        await add({
          app,
          specifiers: [install(other)]
        });
        await expected(output);
        await sleep(AFTER_MILLISECONDS);
        await expected(output);
        expectSameWindow({
          output,
          countBefore
        });
        await expectFollows({
          app,
          output
        });
      } finally {
        output.stop();

        if (link !== undefined) {
          await removeFolder(path.dirname(link.folder));
        }

        await add({
          app,
          specifiers: [current, ...first]
        });
        await removeFolder(folder);
      }
    }
  };
  return scenario;
}

function expectSwaps({ output, count }: {
  readonly output: DevProcess;
  readonly count: number;
}) {
  const swaps = output.matches(WINDOW_SWAP);
  expect({
    isTrue: swaps.length === count,
    otherwise: `expected ${count} swap report(s), not ${swaps.length}: ${swaps.join(" | ")}`
  });
}

async function expectNewPackage(output: DevProcess) {
  // The window prints what it calls before its thread has told of the swap
  await output.shows(/package new/u);
  await output.shows(/\[vite\] swapped \d+ module/u);
  expectSwaps({
    output,
    count: 1
  });
}

const linked = {
  name: "a package linked to a checkout becomes the installed one while the window is open: one swap, and the counter goes on",
  isLinked: true,
  install: (otherPackage: string) => otherPackage,
  expected: expectNewPackage
};
const upgraded = {
  name: "another version of the package is installed while the window is open: one swap, and the counter goes on",
  install: (otherPackage: string) => otherPackage,
  expected: expectNewPackage
};
const svelteInstalled = {
  name: "another svelte is installed while the window is open: the window goes on with the svelte it runs, and one line says so",
  before: ["svelte@5.58.0"],
  install: () => "svelte@5.58.1",
  async expected(output: DevProcess) {
    await output.shows(/svelte 5\.58\.0 goes on running, though svelte 5\.58\.1/u);
    const lines = new Set(output.matches(HELD_LINE));
    expect({
      isTrue: lines.size === 1,
      otherwise: `expected one line on svelte: ${[...lines].join(" | ")}`
    });
  }
};
const viteInstalled = {
  name: "another vite is installed while the window is open: the window goes on",
  before: ["vite@8.4.5"],
  install: () => "vite@8.4.6",
  expected: (output: DevProcess) => output.shows(/restarts in place/u)
};

/**
 * On 0.2.4 each of them fails: a linked checkout never becomes the installed
 * package, an upgrade swaps three times (twice from half an install), a svelte
 * patch leaves the screen on the state it showed, and another vite starts the
 * counter again.
 */
export const installs: readonly Scenario[] = [linked, upgraded, svelteInstalled, viteInstalled]
  .flatMap(installed => Object.values(Host).map(host => installScenario({
    ...installed,
    host
  })));
