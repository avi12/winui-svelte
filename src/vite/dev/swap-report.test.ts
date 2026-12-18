import { onDevSwap } from "#src/dev/runtime/swap-report.js";
import type { DevSwapReport } from "#src/dev/runtime/swap-report.js";
import { startSwapHarness } from "#test/support/swap-harness.ts";
import assert from "node:assert/strict";
import { after, before, test } from "node:test";

// The dev runner folds what the hot swap knows (closures, refused sites) into
// the report and the one log line.

const reports: DevSwapReport[] = [];
let harness: Awaited<ReturnType<typeof startSwapHarness>> | null = null;

function active() {
  assert.ok(harness !== null);
  return harness;
}

before(async () => {
  onDevSwap(report => reports.push(report));
  harness = await startSwapHarness("swap-report");
  await active().settle();
});

after(async () => {
  await harness?.close();
});

test("the closures a swap re-pointed are summed into the report and named in the log line", async () => {
  const code = `export function createMedia() {
  let total = 0;
  return {
    send(value) { total += value; return "v1:" + total; },
    get total() { return total; },
    tick: () => total + 1
  };
}
`;
  const file = active().write({
    name: "media.js",
    code
  });
  const media = await active().runner.import<{ createMedia: () => { send: (value: number) => string } }>(file);
  const made = media.createMedia();
  made.send(1);
  reports.length = 0;
  const logged = active().logged(/closures? re-pointed across/u);

  await active().edit({
    file,
    code: code.replace("v1:", "v2:")
  });
  await logged;

  const [report] = reports;
  assert.ok((report?.closures?.repointed ?? 0) >= 1);
  assert.ok((report?.closures?.total ?? 0) >= 1);
  assert.equal(made.send(1), "v2:2");
});

test("an export a live importer still binds is in the report and the log line", async () => {
  const library = active().write({
    name: "library.js",
    code: "export function used() { return 1; }\nexport const shared = 3;\n"
  });
  const importer = active().write({
    name: "importer.js",
    code: "import { used, shared } from \"./library.js\";\nexport const make = () => () => used() + shared;\n"
  });
  const { make } = await active().runner.import<{ make: () => () => number }>(importer);
  make()();
  reports.length = 0;
  const logged = active().logged(/not swapped: .*used removed, still referenced by/u);

  await active().edit({
    file: library,
    code: "export function renamed() { return 1; }\nexport const shared = 3;\n"
  });
  await logged;

  assert.equal(reports[0]?.unswappable.some(({ reason }) => reason.startsWith("restart needed: used removed")), true);
});
