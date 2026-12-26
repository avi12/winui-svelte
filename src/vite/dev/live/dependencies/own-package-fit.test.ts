import { changedBindingsLine, holdUnfit, isFitting } from "./own-package-fit.ts";
import { ownPackageName } from "./package-identity.ts";
import { heldPackages, readRoot, registry } from "./package-registry.ts";
import { forgetDisk, restore, supersessions } from "./served-packages.ts";
import { removeFolder } from "#test/support/remove-folder.ts";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, realpathSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";

// Another version of this package that the running threads cannot take is held whole.

const RUNNING = {
  projection: "1.0.0",
  svelte: "5.50.0 - 5.60.0"
};

test("a version that needs another projection, or does not take the svelte that runs, does not fit", () => {
  function fits({ next, svelte = "5.58.0" }: {
    readonly next: Partial<typeof RUNNING>;
    readonly svelte?: string;
  }) {
    return isFitting({
      running: RUNNING,
      next: {
        ...RUNNING,
        ...next
      },
      svelte
    });
  }

  assert.equal(
    fits({
     next: {} 
  }), true
  );
  assert.equal(
    fits({
     next: {
     projection: "1.0.1" 
  } 
  }), false
  );
  assert.equal(
    fits({
     next: {
     svelte: "5.58.1 - 5.70.0" 
  } 
  }), false
  );
  assert.equal(
    fits({
     next: {
     svelte: "5.9.0 - 5.58.0" 
  } 
  }), true
  );
  assert.equal(
    fits({
     next: {
     svelte: "^5.0.0" 
  } 
  }), true, "a range written another way is the package manager's to judge"
  );
});

test("this package is read from where it was while the installed one needs another projection, and moves once one fits", async () => {
  const parent = realpathSync.native(mkdtempSync(path.join(tmpdir(), "winui-fit-")));
  const name = ownPackageName() ?? "";
  const checkout = path.join(parent, "checkout");
  const app = path.join(parent, "app");
  const installed = path.join(app, "node_modules", name);
  function writeManifest({ folder, version, projection }: {
    readonly folder: string;
    readonly version: string;
    readonly projection: string;
  }) {
    mkdirSync(folder, { recursive: true });
    writeFileSync(
      path.join(folder, "package.json"), JSON.stringify({
      name,
      version,
      dependencies: {
         "@microsoft/dynwinrt": projection 
      }
    })
    );
  }

  try {
    writeManifest({
      folder: checkout,
      version: "1.0.0",
      projection: "1.0.0"
    });
    writeManifest({
      folder: installed,
      version: "2.0.0",
      projection: "2.0.0"
    });
    restore({
      apps: [app],
      handed: [],
      packages: [
        {
          root: checkout,
          name,
          version: "1.0.0",
          now: checkout,
          importers: [
            {
              owner: app,
              file: path.join(app, "package.json")
            }
          ],
          requirements: {
            projection: "1.0.0",
            svelte: undefined
          }
        }
      ]
    });
    supersessions();
    holdUnfit();
    const [served] = registry.packages;
    assert.ok(served);
    assert.equal(readRoot(served), checkout);
    assert.deepEqual(heldPackages(), [
      {
        name,
        running: "1.0.0",
        installed: "2.0.0"
      }
    ]);

    writeManifest({
      folder: installed,
      version: "3.0.0",
      projection: "1.0.0"
    });
    forgetDisk();
    holdUnfit();
    assert.equal(readRoot(served), installed);
    assert.deepEqual(heldPackages(), []);
  } finally {
    restore({
      apps: [],
      packages: [],
      handed: []
    });
    await removeFolder(parent);
  }
});

test("other bindings in the installed version are told of, and the same ones are not", async () => {
  const root = realpathSync.native(mkdtempSync(path.join(tmpdir(), "winui-bindings-")));
  const name = ownPackageName() ?? "";
  function build(sizes: string) {
    mkdirSync(path.join(root, "dist"), { recursive: true });
    writeFileSync(
      path.join(root, "dist", "build-manifest.json"), JSON.stringify({
        version: "1.0.0",
        unpublished: [],
        folders: {
          bindings: {
            count: sizes.length,
            sizes
          }
        }
      })
    );
  }

  try {
    restore({
      apps: [],
      handed: [],
      packages: [
        {
          root,
          name,
          version: "1.0.0",
          now: root,
          importers: [],
          bindings: "one"
        }
      ]
    });
    build("one");
    assert.equal(changedBindingsLine(), undefined);
    build("three");
    assert.match(changedBindingsLine() ?? "", /bindings of winui-svelte changed/u);
  } finally {
    restore({
      apps: [],
      packages: [],
      handed: []
    });
    await removeFolder(root);
  }
});
