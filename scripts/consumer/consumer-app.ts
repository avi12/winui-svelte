import { packageManagerInvocation } from "#scripts/package-manager.ts";
import { removeFolder } from "#test/support/remove-folder.ts";
import { execFileSync, spawn, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, renameSync, symlinkSync, unlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { stripVTControlCharacters } from "node:util";
import { z } from "zod";

/**
 * An app of its own outside the repository, with the package installed from
 * its tarball as a user installs it: nothing in it can reach the repository's
 * sources, so a file the tarball lacks, or a change nobody committed, shows.
 */
const INSTALL_TIMEOUT_MILLISECONDS = 300_000;
const STEP_TIMEOUT_MILLISECONDS = 90_000;
const POLL_MILLISECONDS = 50;
const SHOWN_LINES = 25;
const DEPENDENCIES_FOLDER = "node_modules";
const MOVE_TIMEOUT_MILLISECONDS = 30_000;
const APP_MANIFEST = {
  name: "consumer",
  private: true,
  type: "module"
};
// Windows open off screen and never take the focus
const BACKGROUND_VARIABLE = "WINUI_SVELTE_BACKGROUND";
// What a dev run or a test hands its children, which a user's shell has not
const INHERITED_VARIABLES = /^(?:NODE_ENV$|FORCE_COLOR$|WINUI_|npm_)/iu;

/** The program that runs the app. */
export const Runtime = {
  NODE: "node",
  BUN: "bun"
} as const;
/** One of the values of `Runtime`. */
export type Runtime = typeof Runtime[keyof typeof Runtime];

const installedManifestSchema = z.object({
  version: z.string(),
  bin: z.object({ winui: z.string() }),
  exports: z.record(z.string(), z.union([z.string(), z.record(z.string(), z.unknown())]))
});

function appEnvironment() {
  const inherited = Object.entries(process.env).filter(([name]) => !INHERITED_VARIABLES.test(name));
  return {
    ...Object.fromEntries(inherited),
    [BACKGROUND_VARIABLE]: "1",
    NO_COLOR: "1"
  };
}

// Windows lets go of the files of a program some time after it was stopped
async function moveFolder({ from, to }: {
  readonly from: string;
  readonly to: string;
}) {
  const deadline = Date.now() + MOVE_TIMEOUT_MILLISECONDS;
  while (existsSync(from)) {
    try {
      renameSync(from, to);
    } catch (error) {
      if (Date.now() > deadline) {
        throw error;
      }

      await sleep(POLL_MILLISECONDS);
    }
  }
}

/** A program of the app that is running, and what it has written. */
class AppProcess {
  private readonly child;
  private output = "";

  constructor({ runtime, args, cwd }: {
    readonly runtime: Runtime;
    readonly args: readonly string[];
    readonly cwd: string;
  }) {
    this.child = spawn(runtime, [...args], {
      cwd,
      env: appEnvironment(),
      stdio: ["ignore", "pipe", "pipe"],
      windowsHide: true
    });
    for (const stream of [this.child.stdout, this.child.stderr]) {
      stream.on("data", chunk => {
        this.output += stripVTControlCharacters(String(chunk));
      });
    }
  }

  /** What each match of `pattern` in the output so far names, in order. */
  matches(pattern: RegExp) {
    return [...this.output.matchAll(pattern)].map(match => match[0]);
  }

  /** Waits until the output matches, and fails with it when the program ends or says nothing in time. */
  async shows(expected: RegExp) {
    const deadline = Date.now() + STEP_TIMEOUT_MILLISECONDS;
    while (!expected.test(this.output)) {
      const { exitCode } = this.child;
      const hasEnded = exitCode !== null;
      const isLate = Date.now() > deadline;
      if (hasEnded || isLate) {
        const reason = hasEnded ? `the program ended with ${exitCode}` : `nothing in ${STEP_TIMEOUT_MILLISECONDS / 1000} s`;
        // A probe says the same thing many times a second: each line is shown once
        const lines = [...new Set(this.output.split("\n"))].slice(-SHOWN_LINES);
        throw new Error(`expected ${expected}: ${reason}\n${lines.join("\n")}`);
      }

      await sleep(POLL_MILLISECONDS);
    }
  }

  /** Waits until the program has ended by itself with exit code 0, and returns what it wrote. */
  async ends() {
    const deadline = Date.now() + STEP_TIMEOUT_MILLISECONDS;
    while (this.child.exitCode === null && Date.now() < deadline) {
      await sleep(POLL_MILLISECONDS);
    }

    const { exitCode } = this.child;
    if (exitCode !== 0) {
      throw new Error(`expected exit code 0, not ${exitCode ?? "a program that runs on"}:\n${this.output}`);
    }

    return this.output;
  }

  /** Ends the program and what it started. */
  stop() {
    spawnSync("taskkill", ["/PID", String(this.child.pid), "/T", "/F"], { windowsHide: true });
  }
}

/** One of the app's files to run, or without one the `winui` command with `command`. */
interface Invocation {
  readonly runtime: Runtime;
  readonly file?: string;
  readonly command?: readonly string[];
}

/** The fresh app the scenarios run in, one after another. */
export class ConsumerApp {
  readonly folder = realpathSync.native(mkdtempSync(path.join(tmpdir(), "winui consumer-")));

  /** Installs the tarball, as `bun add winui-svelte` installs the published one. */
  constructor(tarball: string) {
    this.write({
      file: "package.json",
      text: `${JSON.stringify(APP_MANIFEST)}\n`
    });
    const invocation = packageManagerInvocation(["add", tarball]);
    if (!invocation) {
      throw new Error("Run this through Bun: bun run check:consumer");
    }

    execFileSync(invocation.command, invocation.args, {
      cwd: this.folder,
      env: appEnvironment(),
      stdio: ["ignore", "ignore", "inherit"],
      timeout: INSTALL_TIMEOUT_MILLISECONDS
    });
  }

  private manifest() {
    return installedManifestSchema.parse(JSON.parse(readFileSync(path.join(this.packageFolder(), "package.json"), "utf8")));
  }

  private packageFolder() {
    return path.join(this.folder, DEPENDENCIES_FOLDER, "winui-svelte");
  }

  private argumentsOf({ file, command = [] }: Invocation) {
    const entry = file === undefined ? path.join(this.packageFolder(), this.manifest().bin.winui) : this.pathOf(file);
    return [entry, ...command];
  }

  /** The version that was installed. */
  version() {
    return this.manifest().version;
  }

  /** The subpaths the installed package exports (`"."`, `"./components"`), without those that are types only. */
  packageExports() {
    return Object.entries(this.manifest().exports)
      .filter(([, target]) => typeof target === "string" || Object.keys(target).some(condition => condition !== "types"))
      .map(([name]) => name);
  }

  /** Where the app's `file` is; an absolute one stays as it is. */
  pathOf(file: string) {
    return path.resolve(this.folder, file);
  }

  read(file: string) {
    return readFileSync(this.pathOf(file), "utf8");
  }

  write({ file, text }: {
    readonly file: string;
    readonly text: string;
  }) {
    mkdirSync(path.dirname(this.pathOf(file)), { recursive: true });
    writeFileSync(this.pathOf(file), text);
  }

  /** Saves `file` with `from` replaced, as an editor does; a file without it is a scenario that no longer fits its app. */
  edit({ file, from, to }: {
    readonly file: string;
    readonly from: string;
    readonly to: string;
  }) {
    const text = this.read(file);
    if (!text.includes(from)) {
      throw new Error(`${file} has no ${JSON.stringify(from)}`);
    }

    this.write({
      file,
      text: text.replace(from, () => to)
    });
  }

  /** Runs one of the app's files, or the `winui` command with `command`. */
  start(invocation: Invocation) {
    return new AppProcess({
      runtime: invocation.runtime,
      args: this.argumentsOf(invocation),
      cwd: this.folder
    });
  }

  /** Runs one of the app's files, or `winui` with `command`, to its end. */
  run(invocation: Invocation) {
    execFileSync(invocation.runtime, this.argumentsOf(invocation), {
      cwd: this.folder,
      env: appEnvironment(),
      stdio: ["ignore", "pipe", "pipe"],
      timeout: INSTALL_TIMEOUT_MILLISECONDS
    });
  }

  /**
   * Moves the installed package out of the app and links it into `node_modules`, as an app that is developed beside
   * a checkout has it: its rebuilds then reach a running app. Outside the app, whose own `dist` nobody watches.
   *
   * @returns The package's folder, and what puts it back.
   */
  async linkPackage() {
    const installed = this.packageFolder();
    const beside = `${this.folder} linked`;
    const linked = path.join(beside, "winui-svelte");
    const dependencies = path.join(beside, DEPENDENCIES_FOLDER);
    mkdirSync(beside);
    await moveFolder({
      from: installed,
      to: linked
    });
    symlinkSync(linked, installed, "junction");
    // What the package itself imports
    symlinkSync(this.pathOf(DEPENDENCIES_FOLDER), dependencies, "junction");
    return {
      folder: linked,
      async restore() {
        unlinkSync(installed);
        unlinkSync(dependencies);
        await moveFolder({
          from: linked,
          to: installed
        });
        await removeFolder(beside);
      }
    };
  }

  /** Empties the app but for what is installed, for the next scenario. */
  async reset() {
    const kept = new Set([DEPENDENCIES_FOLDER, "bun.lock"]);
    for (const name of readdirSync(this.folder).filter(entry => !kept.has(entry))) {
      await removeFolder(this.pathOf(name));
    }

    this.write({
      file: "package.json",
      text: `${JSON.stringify({
        ...APP_MANIFEST,
        dependencies: {
          "winui-svelte": "*"
        }
      })}\n`
    });
  }

  remove() {
    return removeFolder(this.folder);
  }
}
