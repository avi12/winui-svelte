import { SAMPLE_FILES, SampleForm } from "./sample.ts";
import { sampleFiles } from "./sample-files.ts";
import type { SampleFile } from "./sample-files.ts";
import { compileSvelte } from "#src/vite/compile/compile.js";
import { isBun } from "#src/runtime/runtime-engine.js";
import { buildApp } from "#src/vite/build.js";
import { startSwapHarness } from "#test/support/swap-harness.ts";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { after, before, test } from "node:test";
import { parseAst } from "vite";
import { z } from "zod";

// Every sample of the table, in every place it can stand, through every path the package takes an app's code by: the
// compiler alone, the dev server with its hot swap rewrite, and the production build.

const files = sampleFiles();
const BUILT_FOLDER = "built";
const DISPOSED = "disposed";

let harness: Awaited<ReturnType<typeof startSwapHarness>> | null = null;

function active() {
  assert.ok(harness !== null);
  return harness;
}

before(async () => {
  harness = await startSwapHarness("syntax");
  for (const [name, code] of Object.entries(SAMPLE_FILES)) {
    active().write({
      name,
      code
    });
  }

  for (const { name, code } of files) {
    active().write({
      name,
      code
    });
  }
});

after(async () => {
  await harness?.close();
});

const loadedSchema = z.object({
  result: z.string().optional(),
  /** What a sample's top-level resource wrote down, read once its module has run. */
  disposed: z.array(z.string()).optional()
});

function assertRan({ file: { sample }, outcome }: {
  file: SampleFile;
  outcome: unknown;
}) {
  const { result, disposed = [DISPOSED] } = loadedSchema.parse(outcome);
  assert.equal(result, sample.result);
  assert.deepEqual(disposed, [DISPOSED]);
}

for (const file of files) {
  test(`the dev server runs ${file.sample.name}, as ${file.form}`, async () => {
    const loaded = await active().runner.import<{
      readonly result?: string;
      readonly disposed?: string[];
      readonly run?: () => Promise<string>;
    }>(path.join(active().root, file.name));
    assertRan({
      file,
      outcome: {
        result: loaded.run === undefined ? loaded.result : await loaded.run(),
        disposed: loaded.disposed
      }
    });
  });
}

test("the compiler alone takes every component and runes module, and writes JavaScript", () => {
  for (const { sample, name, code, form } of files.filter(({ form: place }) => place !== SampleForm.MODULE)) {
    function compiled() {
      return compileSvelte({
        filename: path.join(active().root, name),
        source: code
      });
    }

    // Asserted, so that the exception goes once Node.js reads it
    const isRefused = sample.isRefusedByNodeStripping === true && form === SampleForm.RUNES && !isBun();
    if (isRefused) {
      assert.throws(compiled, /SyntaxError/u, sample.name);
      continue;
    }

    assert.ok(parseAst(compiled()).body.length > 0, `${sample.name}, as ${form}`);
  }
});

// Each sample's module by its own name, so the output says which one went wrong
function entryOf() {
  const imports = files.map(({ name }, i) => `import * as sample${i} from "./${name}";`);
  const outcomes = files.map(({ name }, i) => `${JSON.stringify(name)}: { result: await (sample${i}.run ?? (() => sample${i}.result))(), disposed: sample${i}.disposed }`);
  return `${imports.join("\n")}\nconsole.log(JSON.stringify({ ${outcomes.join(", ")} }));\n`;
}

for (const isMinified of [false, true]) {
  test(`the build runs all of them, ${isMinified ? "minified" : "as written"}`, async () => {
    const { root, write } = active();
    write({
      name: "entry.js",
      code: entryOf()
    });
    const outDirectory = path.join(root, BUILT_FOLDER);
    await buildApp({
      root,
      entries: {
         entry: path.join(root, "entry.js") 
      },
      outDirectory,
      isMinified,
      config: {
         logLevel: "silent" 
      }
    });
    const printed = execFileSync(process.execPath, [path.join(outDirectory, "entry.js")], { encoding: "utf8" });
    const outcomes = z.record(z.string(), z.unknown()).parse(JSON.parse(printed));
    for (const file of files) {
      assertRan({
        file,
        outcome: outcomes[file.name]
      });
    }
  });
}
