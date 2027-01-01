import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, test } from "node:test";
import { Worker } from "node:worker_threads";
import { PACKAGE_FOLDERS_VARIABLE } from "#src/vite/hot-swap/package-folders.js";
import { nameApp } from "./package-registry.ts";
import { externalFile, fileNow, forgetDisk, nativeFile, restore, servedId, snapshot, supersessions } from "./served-packages.ts";

const NOTHING_KNOWN = {
  apps: [],
  packages: [],
  handed: []
};
let parent = "";

function inParent(file: string) {
  return path.join(parent, ...file.split("/"));
}

function install({ folder, name, version }: {
  folder: string;
  name: string;
  version: string;
}) {
  mkdirSync(inParent(folder), { recursive: true });
  const manifest = JSON.stringify({
    name,
    version
  });
  writeFileSync(inParent(`${folder}/package.json`), manifest);
  writeFileSync(inParent(`${folder}/index.js`), `export const version = "${version}";\n`);
}

function remove(folder: string) {
  rmSync(inParent(folder), {
    recursive: true,
    force: true
  });
}

function servedTo(importer: string) {
  return (file: string) => servedId({
    file: inParent(file),
    importer: inParent(importer)
  });
}

beforeEach(() => {
  parent = realpathSync.native(mkdtempSync(path.join(tmpdir(), "winui-served-")));
  restore(NOTHING_KNOWN);
  install({
    folder: "app",
    name: "served-app",
    version: "1.0.0"
  });
  nameApp(inParent("app"));
});

afterEach(() => {
  restore(NOTHING_KNOWN);
  rmSync(parent, {
    recursive: true,
    force: true
  });
});

// `one` and `two` are installed in the app; `one` has its own `dep`, `two` finds the app's.
function installTwoVersions() {
  install({
    folder: "app/node_modules/one",
    name: "one",
    version: "1.0.0"
  });
  install({
    folder: "app/node_modules/two",
    name: "two",
    version: "1.0.0"
  });
  install({
    folder: "app/node_modules/one/node_modules/dep",
    name: "dep",
    version: "1.0.0"
  });
  install({
    folder: "app/node_modules/dep",
    name: "dep",
    version: "2.0.0"
  });
}

const OLD_DEP = "app/node_modules/one/node_modules/dep/index.js";
const NEW_DEP = "app/node_modules/dep/index.js";
const ONE = "app/node_modules/one/index.js";
const TWO = "app/node_modules/two/index.js";

test("two versions side by side stay two packages, also once one of them is installed elsewhere", () => {
  installTwoVersions();
  assert.equal(servedTo(ONE)(OLD_DEP), inParent(OLD_DEP));
  assert.equal(servedTo(TWO)(NEW_DEP), inParent(NEW_DEP));
  forgetDisk();
  assert.deepEqual(supersessions(), []);

  // `two` gets a version of its own; what `one` has stays as it is
  install({
    folder: "app/node_modules/two/node_modules/dep",
    name: "dep",
    version: "3.0.0"
  });
  forgetDisk();
  assert.deepEqual(supersessions().map(({ now }) => now), [inParent("app/node_modules/two/node_modules/dep")]);
  assert.equal(fileNow(inParent(NEW_DEP)), inParent("app/node_modules/two/node_modules/dep/index.js"));
  assert.equal(fileNow(inParent(OLD_DEP)), inParent(OLD_DEP));
});

test("a second version for one importer does not take the ids another importer still holds", () => {
  install({
    folder: "app/node_modules/one",
    name: "one",
    version: "1.0.0"
  });
  install({
    folder: "app/node_modules/dep",
    name: "dep",
    version: "1.0.0"
  });
  for (const importer of ["app/entry.js", ONE]) {
    assert.equal(servedTo(importer)(NEW_DEP), inParent(NEW_DEP));
  }

  install({
    folder: "app/node_modules/one/node_modules/dep",
    name: "dep",
    version: "2.0.0"
  });
  forgetDisk();
  assert.deepEqual(supersessions(), []);
  assert.equal(fileNow(inParent(NEW_DEP)), inParent(NEW_DEP));
  assert.equal(servedTo(ONE)(OLD_DEP), inParent(OLD_DEP));
});

test("two versions an install made one keep the ids each importer holds", () => {
  installTwoVersions();
  servedTo(ONE)(OLD_DEP);
  servedTo(TWO)(NEW_DEP);
  remove("app/node_modules/one/node_modules");
  forgetDisk();
  supersessions();
  assert.equal(servedTo(ONE)(NEW_DEP), inParent(OLD_DEP));
  assert.equal(servedTo(TWO)(NEW_DEP), inParent(NEW_DEP));
  assert.equal(fileNow(inParent(OLD_DEP)), inParent(NEW_DEP));
});

test("a package whose importer moved with it is found from the importer's new place", () => {
  for (const store of ["first", "second"]) {
    install({
      folder: `${store}/one`,
      name: "one",
      version: store
    });
    install({
      folder: `${store}/one/node_modules/dep`,
      name: "dep",
      version: store
    });
  }

  install({
    folder: "app/node_modules/one",
    name: "one",
    version: "0.0.0"
  });
  restore({
    apps: [inParent("app")],
    handed: [],
    packages: [
      {
        root: inParent("first/one/node_modules/dep"),
        name: "dep",
        version: "first",
        now: inParent("first/one/node_modules/dep"),
        importers: [
          {
            owner: inParent("first/one"),
            file: inParent("first/one/index.js")
          }
        ]
      },
      {
        root: inParent("first/one"),
        name: "one",
        version: "first",
        now: inParent("second/one"),
        importers: []
      }
    ]
  });
  supersessions();
  assert.equal(fileNow(inParent("first/one/node_modules/dep/index.js")), inParent("second/one/node_modules/dep/index.js"));
});

test("Svelte's files are read from the version that runs for as long as it is there", () => {
  for (const [folder, version] of [["app/node_modules/svelte", "5.0.0"], ["app/node_modules/one", "1.0.0"]] as const) {
    install({
      folder,
      name: path.basename(folder),
      version
    });
  }

  const first = "app/node_modules/svelte/index.js";
  servedTo(ONE)(first);
  install({
    folder: "app/node_modules/one/node_modules/svelte",
    name: "svelte",
    version: "5.0.1"
  });
  const second = "app/node_modules/one/node_modules/svelte/index.js";
  forgetDisk();
  supersessions();
  assert.equal(servedTo(ONE)(second), inParent(first));
  assert.equal(fileNow(inParent(first)), inParent(first));
  remove("app/node_modules/svelte");
  forgetDisk();
  assert.equal(fileNow(inParent(first)), inParent(second));
});

test("Node keeps the url of the same version installed elsewhere, and is given another version by where it is", () => {
  install({
    folder: "app/node_modules/.store/one/node_modules/dep",
    name: "dep",
    version: "1.0.0"
  });
  const first = "app/node_modules/.store/one/node_modules/dep/index.js";
  assert.equal(externalFile(inParent(first)), inParent(first));
  remove("app/node_modules/.store");
  install({
    folder: "app/node_modules/dep",
    name: "dep",
    version: "1.0.0"
  });
  assert.equal(externalFile(inParent(NEW_DEP)), inParent(first));
  install({
    folder: "app/node_modules/dep",
    name: "dep",
    version: "2.0.0"
  });
  assert.equal(externalFile(inParent(NEW_DEP)), inParent(first), "installed over the folder it stands in");
  install({
    folder: "app/node_modules/one/node_modules/dep",
    name: "dep",
    version: "3.0.0"
  });
  assert.equal(externalFile(inParent(OLD_DEP)), inParent(OLD_DEP));
});

test("a native module of the app is loaded from where another version of it is now", () => {
  install({
    folder: "checkout",
    name: "dep",
    version: "1.0.0"
  });
  install({
    folder: "app/node_modules/dep",
    name: "dep",
    version: "2.0.0"
  });
  const id = inParent("checkout/index.js");
  assert.equal(nativeFile(id), id);
  restore({
    apps: [inParent("app")],
    handed: [],
    packages: [
      {
        root: inParent("checkout"),
        name: "dep",
        version: "1.0.0",
        now: inParent("app/node_modules/dep"),
        importers: []
      }
    ]
  });
  assert.equal(nativeFile(id), inParent(NEW_DEP));
});

test("this package installed elsewhere names both of its built folders as its own code", () => {
  const before = process.env[PACKAGE_FOLDERS_VARIABLE];
  try {
    install({
      folder: "app/node_modules/winui-svelte",
      name: "winui-svelte",
      version: "9.9.9"
    });
    restore({
      apps: [inParent("app")],
      handed: [],
      packages: [
        {
          root: inParent("checkout"),
          name: "winui-svelte",
          version: "1.0.0",
          now: inParent("checkout"),
          importers: [
            {
              owner: inParent("app"),
              file: inParent("app/entry.js")
            }
          ]
        }
      ]
    });
    supersessions();
    const named = (process.env[PACKAGE_FOLDERS_VARIABLE] ?? "").split(path.delimiter);
    assert.ok(named.includes(inParent("checkout/dist")));
    assert.ok(named.includes(inParent("app/node_modules/winui-svelte/dist")));
  } finally {
    if (before === undefined) {
      delete process.env[PACKAGE_FOLDERS_VARIABLE];
    } else {
      process.env[PACKAGE_FOLDERS_VARIABLE] = before;
    }
  }
});

const WORKER = `
  const { parentPort, workerData } = require("node:worker_threads");
  import(workerData.module).then(served => {
    served.restore(workerData.state);
    parentPort.postMessage({
      id: served.servedId({ file: workerData.file, importer: workerData.importer }),
      now: served.fileNow(workerData.id)
    });
  });
`;

test("a server in another thread gives the same ids once it was given what this one knows", async () => {
  installTwoVersions();
  const id = servedTo(ONE)(OLD_DEP);
  remove("app/node_modules/one/node_modules");
  forgetDisk();
  supersessions();
  const worker = new Worker(WORKER, {
    eval: true,
    workerData: {
      module: new URL("served-packages.ts", import.meta.url).href,
      state: snapshot(),
      file: inParent(NEW_DEP),
      importer: inParent(ONE),
      id
    }
  });
  const answer = await new Promise((resolve, reject) => {
    worker.once("message", resolve);
    worker.once("error", reject);
  });
  await worker.terminate();
  assert.deepEqual(answer, {
    id,
    now: inParent(NEW_DEP)
  });
});

test("a package missing from the app mid-install is not taken as moved to a node_modules above the app", () => {
  install({
    folder: "app/node_modules/dep",
    name: "dep",
    version: "1.0.0"
  });
  install({
    folder: "node_modules/dep",
    name: "dep",
    version: "1.0.0"
  });
  assert.equal(servedTo("app/src/index.js")("app/node_modules/dep/index.js"), inParent("app/node_modules/dep/index.js"));
  remove("app/node_modules/dep");
  forgetDisk();
  assert.deepEqual(supersessions(), []);
  assert.equal(fileNow(inParent("app/node_modules/dep/index.js")), inParent("app/node_modules/dep/index.js"));
});

test("a node_modules above the app that holds its workspace is where a package moves to", () => {
  const rootManifest = JSON.stringify({
    name: "root",
    version: "1.0.0",
    workspaces: ["app"]
  });
  writeFileSync(inParent("package.json"), rootManifest);
  install({
    folder: "app/node_modules/dep",
    name: "dep",
    version: "1.0.0"
  });
  assert.equal(servedTo("app/src/index.js")("app/node_modules/dep/index.js"), inParent("app/node_modules/dep/index.js"));
  remove("app/node_modules/dep");
  install({
    folder: "node_modules/dep",
    name: "dep",
    version: "1.0.0"
  });
  forgetDisk();
  assert.deepEqual(supersessions().map(({ now }) => now), [inParent("node_modules/dep")]);
});

const INSTANCE_A = "app/node_modules/.bun/pkg@1.0.0+a/node_modules/pkg";
const INSTANCE_B = "app/node_modules/.bun/pkg@1.0.0+b/node_modules/pkg";
const INSTANCE_C = "app/node_modules/.bun/pkg@1.0.0+c/node_modules/pkg";

function link({ from, to }: {
  from: string;
  to: string;
}) {
  rmSync(inParent(from), {
    recursive: true,
    force: true
  });
  mkdirSync(path.dirname(inParent(from)), { recursive: true });
  symlinkSync(inParent(to), inParent(from), "junction");
}

test("a reinstall that only re-hashes the instance folder of the same version stays one package", () => {
  for (const instance of [INSTANCE_A, INSTANCE_B, INSTANCE_C]) {
    install({
      folder: instance,
      name: "pkg",
      version: "1.0.0"
    });
  }

  link({
    from: "app/node_modules/pkg",
    to: INSTANCE_A
  });
  link({
    from: "app/node_modules/lib/node_modules/pkg",
    to: INSTANCE_A
  });
  install({
    folder: "app/node_modules/lib",
    name: "lib",
    version: "1.0.0"
  });
  const entry = "app/entry.js";
  const lib = "app/node_modules/lib/index.js";
  assert.equal(servedTo(entry)(`${INSTANCE_A}/index.js`), inParent(`${INSTANCE_A}/index.js`));
  assert.equal(servedTo(lib)(`${INSTANCE_A}/index.js`), inParent(`${INSTANCE_A}/index.js`));

  link({
    from: "app/node_modules/pkg",
    to: INSTANCE_B
  });
  forgetDisk();
  supersessions();
  assert.equal(servedTo(entry)(`${INSTANCE_B}/index.js`), inParent(`${INSTANCE_A}/index.js`));
  assert.equal(servedTo(lib)(`${INSTANCE_B}/index.js`), inParent(`${INSTANCE_A}/index.js`));
  assert.equal(servedTo(lib)(`${INSTANCE_A}/index.js`), inParent(`${INSTANCE_A}/index.js`));
  assert.equal(fileNow(inParent(`${INSTANCE_A}/index.js`)), inParent(`${INSTANCE_B}/index.js`));

  // The other importer's own instance: the files are read from one folder, whichever importer asks next
  link({
    from: "app/node_modules/lib/node_modules/pkg",
    to: INSTANCE_C
  });
  forgetDisk();
  supersessions();
  const places = [[lib, INSTANCE_C], [entry, INSTANCE_B], [lib, INSTANCE_C]].map(([importer = "", instance = ""]) => {
    assert.equal(servedTo(importer)(`${instance}/index.js`), inParent(`${INSTANCE_A}/index.js`));
    return fileNow(inParent(`${INSTANCE_A}/index.js`));
  });
  assert.equal(new Set(places).size, 1);
});
