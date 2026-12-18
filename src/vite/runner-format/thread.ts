import { localLine, switchableLine } from "./local-line.ts";
import { manifestFile, parseManifest, RUNNER_FOLDER } from "./manifest.ts";
import type { ThreadManifest } from "./manifest.ts";
import { onDevRunChange } from "#src/dev/attach/follow-dev-run.js";
import { devThreadSource } from "#src/dev/workers/dev-entries.js";
import type { DevThread } from "#src/dev/workers/dev-run-file.js";
import { createLineModuleRunner, portLine } from "#src/vite/dev/runner.js";
import { connectModulePipe, ModuleEnvironmentName } from "#src/vite/dev/workers/module-pipe.js";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

/**
 * A thread that swaps in place for as long as it runs: its module runner
 * starts on a dev run's pipe, or on the runner format the build wrote beside
 * the bundle, and moves to each dev run that starts later, which swaps the
 * modules that differ (`revalidate`); when the run ends, the thread keeps the
 * code it last ran and answers its next imports from the build again.
 */

function readManifest({ folder, thread }: { readonly folder: string; readonly thread: DevThread }) {
  const file = manifestFile({
    outDirectory: folder,
    thread
  });
  return existsSync(file) ? parseManifest(readFileSync(file, "utf8")) : undefined;
}

// An external module the build shipped loads from its copy; one a dev run added, from where the run says
function externalsOf({ folder, manifest }: { readonly folder: string; readonly manifest: ThreadManifest }) {
  return (url: string) => {
    const copy = manifest.externals[url];
    return copy === undefined ? url : pathToFileURL(path.join(folder, RUNNER_FOLDER, copy)).href;
  };
}

function pipeLine(pipe: string) {
  return portLine(
           connectModulePipe({
    name: pipe,
    environment: ModuleEnvironmentName.WINDOW
  })
         );
}

/**
 * Loads a thread through a module runner that follows the dev runs.
 *
 * @returns The thread's module, or its bundle's when there is neither a dev run nor a runner format.
 */
export async function loadSwappableThread<TModule>({ thread, folder, bundled }: {
  readonly thread: DevThread;
  /** The folder of the bundle, where a runner-format build wrote its files. */
  readonly folder: string;
  readonly bundled: () => Promise<TModule>;
}) {
  const source = devThreadSource(thread);
  const manifest = readManifest({
    folder,
    thread
  });
  const entry = source?.file.replaceAll("\\", "/") ?? manifest?.entry;
  const local = manifest === undefined ? undefined : localLine(manifest);
  let pipe = source?.pipe;
  const first = pipe === undefined ? local : pipeLine(pipe);
  const isUnserved = entry === undefined || first === undefined;
  if (isUnserved) {
    return bundled();
  }

  const { line, switchTo } = switchableLine(first);
  const { runner, revalidate } = createLineModuleRunner({
    line,
    mapExternal: manifest === undefined ? undefined : externalsOf({
      folder,
      manifest
    })
  });
  onDevRunChange(() => {
    const next = devThreadSource(thread)?.pipe;
    if (next === pipe) {
      return;
    }

    pipe = next;

    if (next === undefined) {
      // The run ended: the thread keeps its code, and its next import is answered by the build
      if (local !== undefined) {
        switchTo(local);
      }

      return;
    }

    switchTo(pipeLine(next));
    revalidate().catch((error: unknown) => process.stderr.write(`dev: the ${thread} thread could not take the dev run's modules: ${String(error)}\n`));
  });
  return runner.import<TModule>(entry);
}
