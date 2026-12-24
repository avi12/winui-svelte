import { PACKAGE_FOLDERS_VARIABLE } from "#src/vite/hot-swap/package-folders.js";
import { startSwapHarnessWith } from "#test/support/swap-harness.ts";
import assert from "node:assert/strict";
import path from "node:path";
import { after, before, test } from "node:test";

// A rebuild of the package changes many modules at once. The app's timers and
// events must never run into some of them new and some old, and a table or a
// cache of the older build must not outlive it.

const LINKS = 12;

let harness: Awaited<ReturnType<typeof startSwapHarnessWith>> | null = null;

function active() {
  assert.ok(harness !== null);
  return harness;
}

before(async () => {
  process.env[PACKAGE_FOLDERS_VARIABLE] = path.join(import.meta.dirname, "..", "..", "..", ".verify");
  harness = await startSwapHarnessWith({
    name: "package-batch",
    config: {
      plugins: [
        {
          // As a component's sheet is named for the component's file
          name: "names-a-sheet",
          hotUpdate({ file }) {
            const sheet = file.endsWith("part.js") ? this.environment.moduleGraph.getModulesByFile(file.replace("part.js", "sheet.js")) : undefined;
            return sheet === undefined ? undefined : [...sheet];
          }
        }
      ]
    }
  });
  await active().settle();
});

after(async () => {
  await harness?.close();
});

/** Writes a build of the package, and waits until the window has taken it. */
async function rebuild(files: Readonly<Record<string, string>>) {
  const { lines } = active();
  lines.length = 0;
  for (const [name, code] of Object.entries(files)) {
    active().write({
      name,
      code
    });
  }

  await active().logged(/swapped \d+ module/u);
}

/** A chain of modules, each of which calls the next with a list, or, in the next build, with an object that holds it. */
function chain({ isNext }: {
  isNext: boolean;
}) {
  const taken = isNext ? "{ list }" : "list";
  const files = new Map([
    [`link${LINKS}.js`, `export function link${LINKS}(${taken}) { return list.length${isNext ? " * 10" : ""}; }\n`],
    ["start.js", `import { link0 } from "./link0.js";\nexport function start() { return link0(${isNext ? "{ list: [1, 2] }" : "[1, 2]"}); }\n`]
  ]);
  for (let i = 0; i < LINKS; i += 1) {
    files.set(`link${i}.js`, `import { link${i + 1} } from "./link${i + 1}.js";\nexport function link${i}(${taken}) { return link${i + 1}(${taken}); }\n`);
  }

  return Object.fromEntries(files);
}

test("what runs during the swap finds the older build or the new one, never both", async () => {
  for (const [name, code] of Object.entries(chain({ isNext: false }))) {
    active().write({
      name,
      code
    });
  }

  const { start } = await active().runner.import<{ start: () => number }>(path.join(active().root, "start.js"));
  assert.equal(start(), 2);
  const seen = new Set<unknown>();
  const timer = setInterval(() => {
    try {
      seen.add(start());
    } catch (error) {
      seen.add(error);
    }
  }, 0);
  try {
    await rebuild(chain({ isNext: true }));
    await active().settle();
  } finally {
    clearInterval(timer);
  }

  assert.deepEqual([...seen], [2, 20]);
});

test("a table takes the new build's entries, and a registry keeps its own", async () => {
  const file = active().write({
    name: "tables.js",
    code: `export const sizes = new Map([["small", 1], ["gone", 2]]);
export const names = ["one"];
export const shapes = { round: { radius: 1 } };
export const added = new Map([["seed", 1]]);
`
  });
  const { sizes, names, shapes, added } = await active().runner.import<{
    sizes: Map<string, number>;
    names: string[];
    shapes: Record<string, object>;
    added: Map<string, number>;
  }>(file);
  added.set("mine", 5);
  await rebuild({
    "tables.js": `export const sizes = new Map([["small", 3], ["large", 9]]);
export const names = ["one", "two"];
export const shapes = { round: { radius: 4 } };
export const added = new Map([["seed", 2], ["more", 3]]);
`
  });

  assert.deepEqual([...sizes], [["small", 3], ["large", 9]]);
  assert.deepEqual(names, ["one", "two"]);
  assert.deepEqual(shapes, {
     round: {
     radius: 4 
  } 
  });
  assert.equal(added.get("mine"), 5);
  assert.equal(added.get("more"), 3);
});

test("a cache of worked out answers starts empty in the new build, wherever it is kept", async () => {
  const derived = path.join(import.meta.dirname, "..", "..", "runtime", "derived-map.ts").replaceAll("\\", "/");
  active().write({
    name: "cache.js",
    code: `import { DerivedMap } from "/@fs/${derived}";\nexport const answers = new DerivedMap();\n`
  });
  const file = active().write({
    name: "answers.js",
    code: `import { answers } from "./cache.js";
export function answer(text) {
  const known = answers.get(text) ?? [text];
  answers.set(text, known);
  return known.length;
}
`
  });
  const { answer } = await active().runner.import<{ answer: (text: string) => string | number }>(file);
  assert.equal(answer("a"), 1);
  await rebuild({
    "answers.js": `import { answers } from "./cache.js";
export function answer(text) {
  const known = answers.get(text) ?? { text };
  answers.set(text, known);
  return known.text;
}
`
  });

  assert.equal(answer("a"), "a");
});

test("a module a plugin names for a file of the build waits for the whole build too", async () => {
  active().write({
    name: "sheet.js",
    code: "export const runs = globalThis.__sheetRuns ??= [];\nruns.push(1);\n"
  });
  const file = active().write({
    name: "part.js",
    code: "export { runs } from \"./sheet.js\";\nexport const part = () => 1;\n"
  });
  const { runs, part } = await active().runner.import<{
    runs: number[];
    part: () => number;
  }>(file);
  await rebuild({ "part.js": "export { runs } from \"./sheet.js\";\nexport const part = () => 2;\n" });

  assert.equal(part(), 2);
  assert.equal(runs.length, 1);
});
