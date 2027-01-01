import { createWindowModuleRunner } from "#src/vite/dev/runner.js";
import { startModuleServer } from "#src/vite/dev/server.js";
import { WINDOW_ENVIRONMENT } from "#src/vite/plugins/plugin.js";
import { removeFolder } from "#test/support/remove-folder.ts";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, realpathSync, symlinkSync, unlinkSync, writeFileSync } from "node:fs";
import path from "node:path";
import { after, before, test } from "node:test";
import { MessageChannel } from "node:worker_threads";
import { fileNow, forgetDisk, supersessions } from "./served-packages.ts";

// Two instances of one version in a package manager's store, each linked in
// for an importer of its own: this package is one module instance for both, and
// any other package is two, as Node and a build have it.

const OWN = "winui-svelte";
const STORE = "node_modules/.bun";
const INSTANCES = ["a", "b"] as const;
type Instance = typeof INSTANCES[number];
const VERIFY_FOLDER = path.join(import.meta.dirname, "..", "..", "..", "..", "..", ".verify");
const BUILD_MANIFEST = JSON.stringify({
  version: "1.0.0",
  unpublished: [],
  folders: {
    ".": {
      count: 2,
      sizes: "as built"
    }
  }
});
let root = "";
let server: Awaited<ReturnType<typeof startModuleServer>> | undefined;
let modules: ReturnType<typeof createWindowModuleRunner> | undefined;
const channel = new MessageChannel();

function write({ file, text }: { file: string; text: string }) {
  const target = path.join(root, file);
  mkdirSync(path.dirname(target), { recursive: true });
  writeFileSync(target, text);
}

function link({ from, to }: { from: string; to: string }) {
  const place = path.join(root, from);
  mkdirSync(path.dirname(place), { recursive: true });
  symlinkSync(path.join(root, to), place, "junction");
}

function instanceFolder({ name, instance }: { name: string; instance: Instance }) {
  return `${STORE}/${name}@1.0.0+${instance}/node_modules`;
}

// One instance in the store, with the version of `peer` it was installed beside
function installInstance({ name, instance, word = "plain" }: { name: string; instance: Instance; word?: string | undefined }) {
  const modules = instanceFolder({
    name,
    instance
  });
  const files = {
    [`${name}/package.json`]: JSON.stringify({
      name,
      version: "1.0.0",
      type: "module",
      exports: {
        ".": "./dist/index.js",
        "./late": "./dist/late.js"
      }
    }),
    [`${name}/dist/index.js`]: `import { peer } from "peer";\nexport const token = {};\nexport const word = ${JSON.stringify(word)};\nexport { peer };\n`,
    [`${name}/dist/late.js`]: "export { extra } from \"peer/extra\";\n",
    "peer/package.json": JSON.stringify({
      name: "peer",
      version: `1.0.${INSTANCES.indexOf(instance)}`,
      type: "module",
      exports: {
        ".": "./index.js",
        "./extra": "./extra.js"
      }
    }),
    "peer/index.js": `export const peer = ${JSON.stringify(instance)};\n`,
    "peer/extra.js": `export const extra = ${JSON.stringify(instance)};\n`,
    ...name === OWN && {
       [`${name}/dist/build-manifest.json`]: BUILD_MANIFEST 
    }
  };
  for (const [file, text] of Object.entries(files)) {
    write({
      file: `${modules}/${file}`,
      text
    });
  }
}

// A package of the app that imports `name`, and finds it in the given instance
function installImporter({ importer, name, instance }: { importer: string; name: string; instance: Instance }) {
  write({
    file: `node_modules/${importer}/package.json`,
    text: JSON.stringify({
      name: importer,
      version: "1.0.0",
      type: "module",
      exports: "./index.js"
    })
  });
  write({
    file: `node_modules/${importer}/index.js`,
    text: `export * from ${JSON.stringify(name)};\nexport const late = () => import(${JSON.stringify(`${name}/late`)});\n`
  });
  link({
    from: `node_modules/${importer}/node_modules/${name}`,
    to: `${instanceFolder({
      name,
      instance
    })}/${name}`
  });
}

// A package with an importer for each instance; an instance named in `words` has that word in its files
function installTwins({ name, words = {} }: { name: string; words?: Partial<Record<Instance, string>> }) {
  for (const instance of INSTANCES) {
    installInstance({
      name,
      instance,
      word: words[instance]
    });
    installImporter({
      importer: `importer-${name}-${instance}`,
      name,
      instance
    });
  }
}

before(async () => {
  mkdirSync(VERIFY_FOLDER, { recursive: true });
  root = realpathSync.native(mkdtempSync(path.join(VERIFY_FOLDER, "twins-")));
  write({
    file: "package.json",
    text: JSON.stringify({
      name: "twins-app",
      version: "1.0.0",
      type: "module"
    })
  });
  installTwins({ name: "pkg" });
  installTwins({
    name: "patched",
    words: {
       b: "patched" 
    }
  });
  installTwins({ name: OWN });
  server = await startModuleServer({
    root,
    port: channel.port1,
    config: {
      environments: {
        [WINDOW_ENVIRONMENT]: {
          resolve: {
            noExternal: [/^(?:pkg|patched|peer|importer-.+)$/u]
          }
        }
      }
    }
  });
  modules = createWindowModuleRunner(channel.port2);
});

after(async () => {
  channel.port2.close();
  await removeFolder(root);
});

function importerModule(importer: string) {
  assert.ok(modules !== undefined);
  return modules.runner.import(path.join(root, "node_modules", importer, "index.js"));
}

test("another package patched in one instance only gives each importer the files it is linked to", async () => {
  const plain = await importerModule("importer-patched-a");
  const patched = await importerModule("importer-patched-b");
  assert.deepEqual([plain["word"], patched["word"]], ["plain", "patched"]);
});

test("another package with the same files in two instances keeps the peer each was installed beside", async () => {
  const first = await importerModule("importer-pkg-a");
  const second = await importerModule("importer-pkg-b");
  assert.deepEqual([first["peer"], second["peer"]], ["a", "b"]);
});

test("this package with the same files in two instances is one module instance, and its late files are of the instance it runs from", async () => {
  const first = await importerModule(`importer-${OWN}-a`);
  const second = await importerModule(`importer-${OWN}-b`);
  assert.equal(second["token"], first["token"]);
  const late = await first["late"]();
  assert.equal(late.extra, "a");
  assert.equal(await second["late"](), late);
});

test("the instance this package runs from, once an install removed it, is read from the other one", async () => {
  const [folder, other] = INSTANCES.map(instance => path.join(
    root, instanceFolder({
    name: OWN,
    instance
  })
  ));
  assert.ok(folder !== undefined && other !== undefined);
  const file = path.join(OWN, "dist", "late.js");
  assert.equal(fileNow(path.join(folder, file)), path.join(folder, file));

  // What is known outlives the server, which would restart for the folder that goes
  await server?.close();
  unlinkSync(path.join(root, "node_modules", `importer-${OWN}-a`, "node_modules", OWN));
  await removeFolder(folder);
  forgetDisk();
  supersessions();
  assert.equal(fileNow(path.join(folder, file)), path.join(other, file));
});
