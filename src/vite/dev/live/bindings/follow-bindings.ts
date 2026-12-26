import { createBindingBook } from "./binding-book.ts";
import { reevaluationSet } from "./binding-graph.ts";
import { adoptBindings } from "./adopt-bindings.ts";
import { describeConflicts, registeredInterfaces, signatureConflicts } from "./signature-conflicts.ts";
import { renewCommonJsNames } from "#src/vite/hot-swap/common-js-names.js";
import { errorOf } from "#src/vite/compile/diagnostics.js";
import type { SwapResult } from "#src/vite/dev/swap/state/swap-result.js";
import { SwapResultKind } from "#src/vite/dev/swap/state/swap-result.js";
import { coalesce } from "#src/vite/dev/swap/timing/coalesce.js";
import { existsSync, readFileSync, watch } from "node:fs";
import type { FSWatcher } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";

/**
 * A thread's follower of the generated bindings it loaded: it watches their
 * folder as a whole (a file is reached through the package's own index, from
 * any depth) and, once a regeneration has settled, takes the changed files
 * into the classes the thread holds (`adoptBindings`).
 */
const SETTLE_MILLISECONDS = 500;
const BINDINGS_FOLDER = "/dist/bindings/";
const SCRIPT = /\.[cm]?js$/u;

/** What the follower tells of an adoption; set once the thread can report. */
export interface BindingReporter {
  readonly log: (line: string) => void;
  readonly reportResult: (result: SwapResult) => void;
  readonly reportFailure: (error: Error) => void;
}

/** The folder of the bindings a binding file is in, or undefined for any other file. */
export function bindingsFolderOf(file: string) {
  const plain = file.replaceAll("\\", "/");
  const index = plain.lastIndexOf(BINDINGS_FOLDER);
  return index === -1 ? undefined : file.slice(0, index + BINDINGS_FOLDER.length - 1);
}

/** Creates the thread's follower; `watch` is told of each binding file the thread loads. */
export function createBindingFollower(cache = createRequire(import.meta.url).cache) {
  const book = createBindingBook();
  const watchers = new Map<string, FSWatcher>();
  let reporter: BindingReporter | undefined;
  let adoptions = Promise.resolve();

  function refuse(reason: string) {
    reporter?.log(reason);
    reporter?.reportResult({
      kind: SwapResultKind.FAILED,
      reason
    });
  }

  async function adopt(files: ReadonlySet<string>) {
    const loaded = [...files].filter(file => cache[file] !== undefined && existsSync(file));
    if (loaded.length === 0) {
      return;
    }

    await book.ready;
    for (const file of loaded) {
      const conflicts = signatureConflicts({
        before: book.interfacesOf(file),
        after: registeredInterfaces(readFileSync(file, "utf8"))
      });
      if (conflicts.length > 0) {
        refuse(
          describeConflicts({
          file,
          conflicts
        })
        );
        return;
      }
    }

    const set = reevaluationSet({
      changed: loaded,
      importersOf: file => [...book.importersOf(file)].filter(importer => cache[importer] !== undefined)
    });
    const adopted = adoptBindings({
      bindings: [...set].map(file => ({
        held: file,
        incoming: file
      })),
      cache
    });
    for (const file of set) {
      book.update(file);
    }

    renewCommonJsNames(adopted);
    reporter?.log(`${set.size} binding file(s) were rebuilt: the classes the window holds run them`);
    reporter?.reportResult({ kind: SwapResultKind.APPLIED });
  }

  const settled = coalesce<string>({
    delay: SETTLE_MILLISECONDS,
    flush(files) {
      adoptions = adoptions.then(() => adopt(files)).catch((error: unknown) => reporter?.reportFailure(errorOf(error)));
    }
  });

  return {
    /** Has the thread report adoptions; until then they happen without a word. */
    connect(next: BindingReporter) {
      reporter = next;
    },
    /** Follows the bindings folder of a binding file the thread loaded, once per folder. */
    watch(file: string) {
      const folder = bindingsFolderOf(file);
      if (folder === undefined || watchers.has(folder)) {
        return;
      }

      book.scan(folder);
      const watcher = watch(folder, { recursive: true }, (_event, name) => {
        if (name !== null && SCRIPT.test(name)) {
          settled.add(path.join(folder, name));
        }
      });
      watcher.unref();
      watchers.set(folder, watcher);
    },
    close() {
      for (const watcher of watchers.values()) {
        watcher.close();
      }
    }
  };
}
