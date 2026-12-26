import { staticRequiresOf } from "./binding-graph.ts";
import { registeredInterfaces } from "./signature-conflicts.ts";
import { readdir, readFile } from "node:fs/promises";
import { readFileSync } from "node:fs";
import path from "node:path";

/** What the loaded bindings were when they loaded, which their own text no longer says once a file changed. */
const SCRIPT = /\.[cm]?js$/u;

/** A binding file as it was read: what it takes at load, and the interfaces it registers. */
function entryOf({ file, source }: {
  readonly file: string;
  readonly source: string;
}) {
  return {
    requires: staticRequiresOf({
      file,
      source
    }),
    interfaces: registeredInterfaces(source)
  };
}

/** The static requires and registered interfaces of the binding files of the folders it scanned. */
export function createBindingBook() {
  const entries = new Map<string, ReturnType<typeof entryOf>>();
  const scanned = new Set<string>();
  let scans = Promise.resolve();

  async function scanFolder(folder: string) {
    const names = (await readdir(folder, { recursive: true })).filter(name => SCRIPT.test(name));
    const sources = await Promise.all(
                            names.map(async name => {
      const file = path.join(folder, name);
      return {
        file,
        source: await readFile(file, "utf8").catch(() => "")
      };
    })
                          );
    for (const { file, source } of sources) {
      entries.set(
        file, entryOf({
        file,
        source
      })
      );
    }
  }

  return {
    /** Reads every file of a folder, once; `ready` settles when the folders asked for so far are read. */
    scan(folder: string) {
      if (scanned.has(folder)) {
        return;
      }

      scanned.add(folder);
      scans = scans.then(() => scanFolder(folder)).catch(() => undefined);
    },
    get ready() {
      return scans;
    },
    interfacesOf(file: string) {
      return entries.get(file)?.interfaces ?? new Map();
    },
    /** Takes the file as it is on disk now as the one that is loaded. */
    update(file: string) {
      entries.set(
        file, entryOf({
        file,
        source: readFileSync(file, "utf8")
      })
      );
    },
    *importersOf(file: string) {
      for (const [importer, { requires }] of entries) {
        if (requires.includes(file)) {
          yield importer;
        }
      }
    }
  };
}
