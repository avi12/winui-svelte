import { bareCode } from "#src/vite/dev/live/compiled-code.js";
import { createWindowModuleRunner } from "#src/vite/dev/runner.js";
import { startModuleServer } from "#src/vite/dev/server.js";
import { RUNNER_BUILD_ENVIRONMENT } from "#src/vite/plugins/component-state/runner-build.js";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { after, before, test } from "node:test";
import { MessageChannel } from "node:worker_threads";
import { z } from "zod";

// A dev run that takes over a thread of a runner format build compares each
// module with what the build compiled (`staleModules`): the state keeping the
// run adds must not make a module look changed.

const SOURCE_FOLDER = path.join(import.meta.dirname, "..", "..", "..");
const PAGE = `<script lang="ts">
  import Badge from "./Badge.svelte";
  import { Stage } from "./stage.svelte.ts";
  let count = $state(0);
  let rows = $state([{ name: "a" }]);
  const stage = new Stage();
</script>
<fake-text-block>{count} {rows.length} {stage.step}</fake-text-block>
<Badge />
`;
const BADGE = "<fake-text-block>badge</fake-text-block>\n";
const STAGE = "export class Stage {\n  step = $state(0);\n}\n";
const ENTRY = "export { default } from \"./Page.svelte\";\n";

const loadedSchema = z.object({
  meta: z.object({
    code: z.string()
  }),
  file: z.string()
});

let root = "";
let rootUrl = "";

before(() => {
  const parent = path.join(SOURCE_FOLDER, "..", ".verify");
  mkdirSync(parent, { recursive: true });
  root = realpathSync.native(mkdtempSync(path.join(parent, "runner-build-equal-")));
  rootUrl = root.replaceAll("\\", "/");
  writeFileSync(path.join(root, "Page.svelte"), PAGE);
  writeFileSync(path.join(root, "Badge.svelte"), BADGE);
  writeFileSync(path.join(root, "stage.svelte.ts"), STAGE);
  writeFileSync(path.join(root, "entry.ts"), ENTRY);
});

after(() => {
  rmSync(root, {
    recursive: true,
    force: true
  });
});

// The code a run compiled each module to, by file name
async function compiled({ isRunnerBuild }: { isRunnerBuild: boolean }) {
  if (isRunnerBuild) {
    process.env[RUNNER_BUILD_ENVIRONMENT] = "1";
  }

  const channel = new MessageChannel();
  const server = await startModuleServer({
    root,
    port: channel.port1
  });
  delete process.env[RUNNER_BUILD_ENVIRONMENT];
  const { runner } = createWindowModuleRunner(channel.port2);
  try {
    await runner.import(path.join(root, "entry.ts"));
    const codes = new Map<string, string>();
    for (const node of runner.evaluatedModules.idToModuleMap.values()) {
      const loaded = loadedSchema.safeParse(node);
      const isOwn = loaded.success && node.file.replaceAll("\\", "/").startsWith(rootUrl);
      if (loaded.success && isOwn) {
        codes.set(path.basename(node.file), loaded.data.meta.code);
      }
    }

    return codes;
  } finally {
    await runner.close();
    await server.close();
    channel.port1.close();
    channel.port2.close();
  }
}

test("a module of a dev run is, without its state keeping, the module a runner format build compiled", async () => {
  const build = await compiled({ isRunnerBuild: true });
  const run = await compiled({ isRunnerBuild: false });
  assert.deepEqual([...run.keys()].sort(), ["Badge.svelte", "Page.svelte", "entry.ts", "stage.svelte.ts"]);
  for (const [name, code] of run) {
    assert.equal(bareCode(code), bareCode(build.get(name) ?? ""), name);
  }

  // The dev run did add something, or the test proves nothing
  assert.notEqual(run.get("Page.svelte"), build.get("Page.svelte"));
  assert.match(run.get("Page.svelte") ?? "", /dev\.component-sites/u);
  assert.doesNotMatch(build.get("Page.svelte") ?? "", /keepState|component-sites/u);
});
