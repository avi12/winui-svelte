import type { ManifestConfig } from "#src/config/define-config.js";
import { CONFIG_FILE, loadConfig } from "#src/config/load-config.js";
import { moduleServerConfig, publishDevConfig } from "#src/dev/workers/publish-config.js";
import { spawnLinkedProcess } from "#src/dev/workers/spawn.js";
import { buildApp } from "#src/vite/build.js";
import { modulePipeName } from "#src/vite/dev/workers/module-pipe.js";
import { discoverEntrypoints } from "#src/vite/entrypoints/discover.js";
import { packageSchema } from "#src/vite/msix/options.js";
import { packageApp } from "#src/vite/msix/package.js";
import { spawn } from "node:child_process";
import { cpSync, existsSync } from "node:fs";
import path from "node:path";
import { partCommand } from "./part-command.ts";
import { ATTACH_FLAG, splitAppArguments, TEMPLATE_FLAG, Verb } from "./usage.ts";

export { Verb } from "./usage.ts";

const RUNNER = path.join(import.meta.dirname, `run-background${path.extname(import.meta.filename)}`);
const DEFAULT_OUTPUT = "dist-app";
// The name the background goes by in the dev log
const BACKGROUND_ENTRY = "background";
const TEMPLATES_FOLDER = path.join(import.meta.dirname, "..", "..", "templates");

/** What `winui <verb>` needs: the app's folder and the words after the verb. */
export interface RunOptions {
  readonly root: string;
  readonly args: readonly string[];
}

function templateOf(args: readonly string[]) {
  const iFlag = args.indexOf(TEMPLATE_FLAG);
  return iFlag === -1 ? "minimal" : args[iFlag + 1] ?? "minimal";
}

async function check({ root }: RunOptions) {
  const config = await loadConfig(root);
  const found = Object.values(discoverEntrypoints(root)).map(file => path.relative(root, file).replaceAll("\\", "/"));
  const extra = Object.keys(config.build?.entries ?? {}).map(name => `${name} (build.entries)`);
  const entries = [...found, ...extra];
  const isEmpty = entries.length === 0;
  if (isEmpty) {
    throw new Error(`No entrypoints in ${path.join(root, "entrypoints")}`);
  }

  return `${CONFIG_FILE} is valid (${config.manifest?.name ?? "unnamed"}); entrypoints: ${entries.join(", ")}`;
}

async function build({ root }: RunOptions) {
  const { build: options = {}, vite, hooks, manifest, dev } = await loadConfig(root);
  const outDirectory = path.join(root, options.outDirectory ?? DEFAULT_OUTPUT);
  await buildApp({
    ...options,
    root,
    appId: manifest?.id,
    threads: dev?.threads,
    outDirectory,
    ...vite !== undefined && {
       config: vite 
    }
  });
  await hooks?.["build:done"]?.({
    root,
    outDirectory
  });
  return `built to ${outDirectory}`;
}

function manifestFields(manifest: ManifestConfig | undefined) {
  return {
    ...manifest?.name !== undefined && {
       displayName: manifest.name 
    },
    ...manifest?.description !== undefined && {
       description: manifest.description 
    },
    ...manifest?.logo !== undefined && {
       logo: manifest.logo 
    }
  };
}

async function zip({ root }: RunOptions) {
  const { manifest, package: options = {} } = await loadConfig(root);
  const packagePath = path.join(root, `${manifest?.name ?? "app"}.msix`);
  await packageApp(
          packageSchema.parse({
    ...manifestFields(manifest),
    ...options,
    appDirectory: path.join(root, DEFAULT_OUTPUT),
    packagePath
  })
        );
  return `wrote ${packagePath}`;
}

function init({ root, args }: RunOptions) {
  const template = path.join(TEMPLATES_FOLDER, templateOf(args));
  if (!existsSync(template)) {
    throw new Error(`No template ${templateOf(args)} in ${TEMPLATES_FOLDER}`);
  }

  cpSync(template, root, { recursive: true });
  return `scaffolded ${templateOf(args)} into ${root}`;
}

function submit() {
  return Promise.reject(new Error("submit is a release step and is not run without being asked"));
}

async function attachDev(root: string) {
  const { startAttachedDev } = await import("#src/dev/attach/attach-dev.js");
  const code = await startAttachedDev({
    root,
    attach: true
  });
  return `dev attach ended with ${code}`;
}

async function dev({ root, args }: RunOptions) {
  const { own, forwarded } = splitAppArguments(args);
  if (own.includes(ATTACH_FLAG)) {
    return attachDev(root);
  }

  const { main } = discoverEntrypoints(root);
  if (main === undefined) {
    throw new Error(`No background entrypoint in ${path.join(root, "entrypoints")}`);
  }

  // Where the threads and workers the background starts reach the module server below
  const pipe = modulePipeName();
  await publishDevConfig({
    root,
    environment: process.env,
    childModuleServer: pipe
  });
  // The background runs through a module runner served from here, so a saved
  // file it imports swaps in place and the process (its tray, its database,
  // its window) keeps running, as the window's code does.
  const [{ startModuleServer }, { openWorkerLink }] = await Promise.all([
    import("#src/vite/dev/server.js"),
    import("#src/vite/dev/workers/link.js")
  ]);
  const server = await startModuleServer({
    root,
    ...await moduleServerConfig({ root }),
    pipe
  });
  const runnerArgs = [main, "--dev", ...own, ...forwarded];
  function startBackground() {
    const line = openWorkerLink();
    return line === undefined ? spawn(process.execPath, ["--disable-warning=ExperimentalWarning", RUNNER, ...runnerArgs], {
      cwd: root,
      stdio: "inherit"
    }) : spawnLinkedProcess({
      entry: BACKGROUND_ENTRY,
      sourceFile: RUNNER,
      bundledFile: RUNNER,
      args: runnerArgs,
      server: line,
      options: {
        cwd: root,
        stdio: "inherit"
      }
    });
  }

  // A background that fails (a file it imports is missing mid-move, it
  // throws while it starts) leaves the dev run up: it starts again at the
  // next save. One that ends cleanly, or is stopped, ends the run.
  return new Promise<string>(resolve => {
    function watch(child: ReturnType<typeof startBackground>) {
      child.once("exit", (code, signal) => {
        const hasFailed = code !== 0 && signal === null;
        if (!hasFailed) {
          void server.close();
          resolve(`dev exited with ${code ?? signal}`);
          return;
        }

        console.error(`[winui] the background exited with ${code}; it starts again when a file is saved`);
        server.watcher.once("all", () => watch(startBackground()));
      });
    }

    watch(startBackground());
  });
}

const HANDLERS = {
  [Verb.INIT]: init,
  [Verb.DEV]: dev,
  [Verb.BUILD]: build,
  [Verb.ZIP]: zip,
  [Verb.SUBMIT]: submit,
  [Verb.CHECK]: check,
  [Verb.PART]: partCommand
};

/**
 * Runs one verb of the `winui` command.
 *
 * @param verb - Which verb.
 * @param options - The app's folder and the arguments after the verb.
 * @returns A line saying what happened.
 */
export async function run({ verb, ...options }: RunOptions & { readonly verb: Verb }) {
  return HANDLERS[verb](options);
}
