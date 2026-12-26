import { applyChange } from "./apply-change.ts";
import { createOpenChange } from "./open-change.ts";
import { createLineModuleRunner } from "#src/vite/dev/runner.js";
import { SwapResultKind } from "#src/vite/dev/swap/state/swap-result.js";
import { namePackageFolder } from "#src/vite/hot-swap/package-folders.js";
import { changingLine, isReadable, valueModule } from "#test/support/served-line.ts";
import assert from "node:assert/strict";
import { test } from "node:test";

// A change that the package's own components fail to mount is taken back whole,
// unless a save in flight may be what failed.

const PACKAGE_FOLDER = "C:/pkg-under-test";
const PACKAGE_MODULE = `${PACKAGE_FOLDER}/src/part.ts`;
const COMPONENT = "C:/app/component.ts";

async function start() {
  namePackageFolder(PACKAGE_FOLDER);
  const served = new Map<string, object>([
    [PACKAGE_MODULE, valueModule({
      id: PACKAGE_MODULE,
      value: "old"
    })],
    [COMPONENT, valueModule({
      id: COMPONENT,
      value: "component"
    })]
  ]);
  const { runner } = createLineModuleRunner({ line: changingLine(served) });
  await runner.import(PACKAGE_MODULE);
  await runner.import(COMPONENT);
  runner.hmrClient?.hotModulesMap.set(COMPONENT, {
    id: COMPONENT,
    callbacks: []
  });
  served.set(
    PACKAGE_MODULE, valueModule({
    id: PACKAGE_MODULE,
    value: "new"
  })
  );
  const changes = {
    urls: [PACKAGE_MODULE, COMPONENT],
    externals: new Map(),
    codes: new Map([[PACKAGE_MODULE, valueModule({
      id: PACKAGE_MODULE,
      value: "new"
    }).code]]),
    held: new Map<string, string | undefined>(),
    uncompiled: []
  };
  return {
    runner,
    changes
  };
}

// A component mounts in an effect, before the thread's next turn: the failure comes after the update resolved
function applyWithMountFailure({ runner, changes, open }: Awaited<ReturnType<typeof start>> & {
  readonly open: ReturnType<typeof createOpenChange>;
}) {
  open.open();
  return applyChange({
    runner,
    changes,
    open,
    update() {
      setImmediate(() => open.fail({ error: new Error("mount failed") }));
      return Promise.resolve();
    },
    onKept() {
      assert.fail("no module is kept");
    }
  });
}

function valueOf({ runner }: { readonly runner: Awaited<ReturnType<typeof start>>["runner"] }) {
  // What the thread runs, with no new question to the server
  const loaded: unknown = runner.evaluatedModules.getModuleByUrl(PACKAGE_MODULE)?.exports;
  assert.ok(isReadable(loaded));
  return loaded.read();
}

test("a component that mounts after the update resolved and fails takes the whole change back", async () => {
  const started = await start();
  const outcome = await applyWithMountFailure({
    ...started,
    open: createOpenChange()
  });
  assert.equal(outcome.undoneBy?.message, "mount failed");
  assert.equal(outcome.result.kind, SwapResultKind.FAILED);
  assert.equal(valueOf(started), "old");
  await started.runner.close();
});

test("a failure naming no file is not the package's while a save is in flight", async () => {
  const started = await start();
  const outcome = await applyWithMountFailure({
    ...started,
    open: createOpenChange({ isSaveInFlight: () => true })
  });
  assert.equal(outcome.undoneBy, undefined);
  assert.equal(outcome.result.kind, SwapResultKind.FAILED);
  assert.equal(valueOf(started), "new");
  await started.runner.close();
});
