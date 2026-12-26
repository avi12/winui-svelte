import { startModuleServer } from "#src/vite/dev/server.js";
import { WINDOW_ENVIRONMENT } from "#src/vite/plugins/plugin.js";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, unlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { MessageChannel } from "node:worker_threads";

// A linked package (as `winui-svelte` is linked into an app while both are
// developed) whose own dependencies are installed again under another layout
// while the dev server runs: pnpm's store, then Bun's. The window holds the
// dependency's modules by the ids it was first given, so the server keeps
// answering by those ids, from wherever the files are now.

const PACKAGE_FILES: Record<string, string> = {
  "app/entry.ts": "import { value } from \"lib\";\nexport const shown = value;\n",
  "lib/package.json": "{ \"name\": \"lib\", \"type\": \"module\", \"exports\": \"./index.js\" }\n",
  "lib/index.js": "import { word } from \"dep\";\nexport const value = word;\n"
};

function storeFiles(store: string) {
  const dep = `lib/node_modules/${store}/dep@1.0.0/node_modules/dep`;
  const sub = `lib/node_modules/${store}/sub@1.0.0/node_modules/sub`;
  return {
    files: {
      [`${dep}/package.json`]: "{ \"name\": \"dep\", \"version\": \"1.0.0\", \"type\": \"module\", \"exports\": { \".\": \"./index.js\", \"./extra.js\": \"./extra.js\" } }\n",
      [`${dep}/index.js`]: "import { sub } from \"sub\";\nexport const word = `${sub}!`;\nexport const later = () => import(\"./extra.js\");\n",
      [`${dep}/extra.js`]: "export const extra = 1;\n",
      [`${sub}/package.json`]: "{ \"name\": \"sub\", \"version\": \"1.0.0\", \"type\": \"module\", \"exports\": \"./index.js\" }\n",
      [`${sub}/index.js`]: "export const sub = \"s\";\n"
    },
    // Each package sees its own dependencies beside it, and the linked package sees its direct one.
    links: [
      {
        link: `lib/node_modules/${store}/dep@1.0.0/node_modules/sub`,
        target: sub
      },
      {
        link: "lib/node_modules/dep",
        target: dep
      }
    ]
  };
}

function writeAll({ parent, files }: {
  parent: string;
  files: Record<string, string>;
}) {
  for (const [file, text] of Object.entries(files)) {
    mkdirSync(path.dirname(path.join(parent, file)), { recursive: true });
    writeFileSync(path.join(parent, file), text);
  }
}

function install({ parent, store }: {
  parent: string;
  store: string;
}) {
  const { files, links } = storeFiles(store);
  writeAll({
    parent,
    files
  });
  for (const { link, target } of links) {
    mkdirSync(path.dirname(path.join(parent, link)), { recursive: true });
    rmSync(path.join(parent, link), {
      force: true,
      recursive: false
    });
    symlinkSync(path.join(parent, target), path.join(parent, link), "junction");
  }
}

const SSR_IMPORT = /__vite_ssr_import__\("(?<url>[^"]+)"/gu;

function codeOf(fetched: object) {
  return "code" in fetched && typeof fetched.code === "string" ? fetched.code : "";
}

// The imports of a fetched module that name `name`'s files, past the hot swap runtime's own.
function importsOf({ fetched, name }: {
  fetched: object;
  name: string;
}) {
  return [...codeOf(fetched).matchAll(SSR_IMPORT)].map(match => match.groups?.["url"] ?? "").filter(url => url.includes(`/${name}/`));
}

function idOf(fetched: object) {
  return "id" in fetched && typeof fetched.id === "string" ? fetched.id : "";
}

test("a linked package's dependencies installed again under another layout keep the ids the window holds", async () => {
  const parent = realpathSync.native(mkdtempSync(path.join(tmpdir(), "winui-moved-")));
  writeAll({
    parent,
    files: PACKAGE_FILES
  });
  install({
    parent,
    store: ".pnpm"
  });
  const linked = path.join(parent, "app", "node_modules", "lib");
  mkdirSync(path.dirname(linked), { recursive: true });
  symlinkSync(path.join(parent, "lib"), linked, "junction");
  const channel = new MessageChannel();
  const server = await startModuleServer({
    root: path.join(parent, "app"),
    port: channel.port1,
    config: {
      environments: {
        [WINDOW_ENVIRONMENT]: {
          resolve: {
            noExternal: ["dep"]
          }
        }
      }
    }
  });
  try {
    const environment = server.environments[WINDOW_ENVIRONMENT];
    assert.ok(environment !== undefined);
    const entry = await environment.fetchModule("/entry.ts", undefined, { cached: false });
    const [libUrl = ""] = importsOf({
      fetched: entry,
      name: "lib"
    });
    const lib = await environment.fetchModule(libUrl, idOf(entry), { cached: false });
    const [depUrl = ""] = importsOf({
      fetched: lib,
      name: "dep"
    });
    assert.match(depUrl, /\.pnpm/u);
    const dep = await environment.fetchModule(depUrl, idOf(lib), { cached: false });
    const sub = await environment.fetchModule("sub", idOf(dep), { cached: false });
    assert.ok("externalize" in sub);

    install({
      parent,
      store: ".bun"
    });
    rmSync(path.join(parent, "lib", "node_modules", ".pnpm"), {
      recursive: true,
      force: true
    });

    await test("the linked package, edited, still imports the dependency by its first id", async () => {
      const libFile = path.join(parent, "lib", "index.js");
      writeFileSync(libFile, `${PACKAGE_FILES["lib/index.js"] ?? ""}export const edited = true;\n`);
      for (const node of environment.moduleGraph.getModulesByFile(libFile.replaceAll("\\", "/")) ?? []) {
        environment.moduleGraph.invalidateModule(node);
      }

      const again = await environment.fetchModule(libUrl, idOf(entry), { cached: false });
      const [url = ""] = importsOf({
        fetched: again,
        name: "dep"
      });
      // The runner finds a module it holds by id, whatever url names it.
      const imported = await environment.fetchModule(url, idOf(lib), { cached: false });
      assert.equal(idOf(imported), idOf(dep));
    });
    await test("the dependency answers by its first id, read from where it is now", async () => {
      const again = await environment.fetchModule(depUrl, idOf(lib), { cached: false });
      assert.equal(idOf(again), idOf(dep));
      assert.match("code" in again ? again.code : "", /const word/u);
    });
    await test("an external it imports keeps the url Node already loaded", async () => {
      const again = await environment.fetchModule("sub", idOf(dep), { cached: false });
      assert.deepEqual(again, sub);
    });
    await test("a file of the dependency never loaded before is read from where it is now", async () => {
      const extraUrl = depUrl.replace("index.js", "extra.js");
      const extra = await environment.fetchModule(extraUrl, idOf(dep), { cached: false });
      assert.match("code" in extra ? extra.code : "", /const extra/u);
    });
  } finally {
    await server.close();
    channel.port2.close();
    unlinkSync(linked);
    rmSync(parent, {
      recursive: true,
      force: true
    });
  }
});

const SHEET_IMPORT = /__vite_ssr_import__\("(?<url>[^"]+-winui-css\.js)"/u;

function sheetOf(fetched: object) {
  return SHEET_IMPORT.exec(codeOf(fetched))?.groups?.["url"] ?? "";
}

// 0.2.2 took the sheet, which is no file, for a file of a package that moved: a window with one of the package's own
// styled components (a settings card) did not open, but only in an app that installed the package from npm.
test("a styled component of an installed package brings its sheet, also once the package is installed elsewhere", async () => {
  const parent = realpathSync.native(mkdtempSync(path.join(tmpdir(), "winui-sheet-")));
  function installStyled(folder: string) {
    writeAll({
      parent,
      files: {
        [`app/node_modules/${folder}/styled/package.json`]: "{ \"name\": \"styled\", \"version\": \"1.0.0\", \"type\": \"module\", \"exports\": { \"./*\": \"./*\" } }\n",
        [`app/node_modules/${folder}/styled/Card.svelte`]: "<text-block class=\"card\">Hello</text-block>\n<style>\n  .card { font-size: 20px; }\n</style>\n"
      }
    });
    rmSync(path.join(parent, "app", "node_modules", "styled"), {
      force: true,
      recursive: false
    });
    symlinkSync(path.join(parent, "app", "node_modules", folder, "styled"), path.join(parent, "app", "node_modules", "styled"), "junction");
  }

  writeAll({
    parent,
    files: {
      "app/entry.ts": "import \"styled/Card.svelte\";\n"
    }
  });
  installStyled(".pnpm/styled@1.0.0/node_modules");
  const server = await startModuleServer({
    root: path.join(parent, "app"),
    config: {
      environments: {
        [WINDOW_ENVIRONMENT]: {
          resolve: {
            noExternal: ["styled"]
          }
        }
      }
    }
  });
  try {
    const environment = server.environments[WINDOW_ENVIRONMENT];
    assert.ok(environment !== undefined);
    const entry = await environment.fetchModule("/entry.ts", undefined, { cached: false });
    const [cardUrl = ""] = importsOf({
      fetched: entry,
      name: "styled"
    });
    async function sheetCode() {
      assert.ok(environment !== undefined);
      const card = await environment.fetchModule(cardUrl, idOf(entry), { cached: false });
      const sheet = await environment.fetchModule(sheetOf(card), idOf(card), { cached: false });
      return codeOf(sheet);
    }

    assert.match(await sheetCode(), /20/u);

    installStyled(".bun/styled@1.0.0/node_modules");
    rmSync(path.join(parent, "app", "node_modules", ".pnpm"), {
      recursive: true,
      force: true
    });
    environment.moduleGraph.invalidateAll();
    assert.match(await sheetCode(), /20/u);
  } finally {
    await server.close();
    unlinkSync(path.join(parent, "app", "node_modules", "styled"));
    rmSync(parent, {
      recursive: true,
      force: true
    });
  }
});

const REPLACED_FILES = ["index.js", "first.js", "second.js"];

function replacedFiles({ name, version }: {
  name: string;
  version: string;
}) {
  return {
    "package.json": `{ "name": "${name}", "version": "${version}", "type": "module", "exports": { ".": "./index.js", "./*": "./*" } }\n`,
    "index.js": `export { first } from "./first.js";\nexport { second } from "./second.js";\nexport const own = "${version}";\n`,
    "first.js": `export const first = "${version}";\n`,
    "second.js": `export const second = "${version}";\n`
  };
}

// 0.2.4 knew no package outside `node_modules` and took another version for another package: the window got second
// ids for the new version's modules, or the old content by the first ones.
for (const [order, files] of [["first", REPLACED_FILES], ["last", REPLACED_FILES.toReversed()]] as const) {
  test(`a linked package replaced by a real folder of another version answers by its first ids, its entry asked ${order}`, async () => {
    const parent = realpathSync.native(mkdtempSync(path.join(tmpdir(), "winui-replaced-")));
    const name = `replaced-${order}`;
    const installed = path.join(parent, "app", "node_modules", name);
    function writePackage({ folder, version }: {
      folder: string;
      version: string;
    }) {
      writeAll({
        parent: folder,
        files: replacedFiles({
          name,
          version
        })
      });
    }

    writeAll({
      parent,
      files: {
        "app/package.json": "{ \"name\": \"replacing-app\", \"version\": \"1.0.0\", \"type\": \"module\" }\n",
        "app/entry.ts": files.map(file => `import "${name}/${file}";\n`).join("")
      }
    });
    writePackage({
      folder: path.join(parent, "checkout"),
      version: "1.0.0"
    });
    mkdirSync(path.dirname(installed), { recursive: true });
    symlinkSync(path.join(parent, "checkout"), installed, "junction");
    const server = await startModuleServer({
      root: path.join(parent, "app"),
      config: {
        environments: {
          [WINDOW_ENVIRONMENT]: {
            resolve: {
              noExternal: [name]
            }
          }
        }
      }
    });
    async function fetch(url: string) {
      const environment = server.environments[WINDOW_ENVIRONMENT];
      assert.ok(environment !== undefined);
      return await environment.fetchModule(url, undefined, { cached: false });
    }

    async function entryImports() {
      return [...codeOf(await fetch("/entry.ts")).matchAll(SSR_IMPORT)].map(match => match.groups?.["url"] ?? "").filter(url => files.some(file => url.endsWith(`/${file}`)));
    }

    try {
      const held = new Map<string, string>();
      for (const url of await entryImports()) {
        const fetched = await fetch(url);
        assert.match(codeOf(fetched), /1\.0\.0/u);
        held.set(url, idOf(fetched));
      }

      assert.equal(held.size, files.length);
      // Unlinked, not removed: the checkout stays where it is
      unlinkSync(installed);
      writePackage({
        folder: installed,
        version: "2.0.0"
      });
      await server.restart();

      for (const [url, id] of held) {
        assert.match(id, /checkout/u);
        const fetched = await fetch(url);
        assert.equal(idOf(fetched), id);
        assert.match(codeOf(fetched), /2\.0\.0/u);
      }

      assert.deepEqual(await entryImports(), [...held.keys()]);
    } finally {
      await server.close();
      rmSync(parent, {
        recursive: true,
        force: true
      });
    }
  });
}

test("a package's subpath imported by name is answered again, by the url first given, after the server started again", async () => {
  const parent = realpathSync.native(mkdtempSync(path.join(tmpdir(), "winui-subpath-")));
  writeAll({
    parent,
    files: {
      "app/package.json": "{ \"name\": \"app\", \"version\": \"1.0.0\", \"type\": \"module\" }\n",
      "app/node_modules/dep/package.json": "{ \"name\": \"dep\", \"version\": \"1.0.0\", \"type\": \"module\", \"exports\": { \"./state\": \"./dist/state.js\" } }\n",
      "app/node_modules/dep/dist/state.js": "export const state = 1;\n"
    }
  });
  const channel = new MessageChannel();
  const server = await startModuleServer({
    root: path.join(parent, "app"),
    port: channel.port1,
    config: {
      environments: {
        [WINDOW_ENVIRONMENT]: {
          resolve: {
            noExternal: ["dep"]
          }
        }
      }
    }
  });
  try {
    const first = await server.environments[WINDOW_ENVIRONMENT]?.fetchModule("dep/state", undefined, { cached: false });
    assert.ok(first !== undefined && "url" in first);
    await server.restart();
    const again = await server.environments[WINDOW_ENVIRONMENT]?.fetchModule(first.url, undefined, { cached: false });
    assert.deepEqual(again, first);
  } finally {
    await server.close();
    channel.port1.close();
    rmSync(parent, {
      recursive: true,
      force: true
    });
  }
});

test("a file that is the same in the checkout and in the installed package is the same code, its source map too", async () => {
  const parent = realpathSync.native(mkdtempSync(path.join(tmpdir(), "winui-mapped-")));
  const files = {
    "package.json": "{ \"name\": \"mapped\", \"version\": \"1.0.0\", \"type\": \"module\", \"exports\": { \".\": \"./index.js\" } }\n",
    "index.js": "export const mapped = 1;\n//# sourceMappingURL=index.js.map",
    "index.js.map": JSON.stringify({
      version: 3,
      file: "index.js",
      sources: ["index.ts"],
      sourcesContent: ["export const mapped: number = 1;\n"],
      names: [],
      mappings: "AAAA"
    })
  };
  const installed = path.join(parent, "app", "node_modules", "mapped");
  writeAll({
    parent: path.join(parent, "checkout"),
    files
  });
  writeAll({
    parent,
    files: {
      "app/package.json": "{ \"name\": \"app\", \"version\": \"1.0.0\", \"type\": \"module\" }\n"
    }
  });
  mkdirSync(path.dirname(installed), { recursive: true });
  symlinkSync(path.join(parent, "checkout"), installed, "junction");
  const server = await startModuleServer({
    root: path.join(parent, "app"),
    config: {
      environments: {
        [WINDOW_ENVIRONMENT]: {
          resolve: {
            noExternal: ["mapped"]
          }
        }
      }
    }
  });
  async function fetchCode() {
    const fetched = await server.environments[WINDOW_ENVIRONMENT]?.fetchModule("mapped", undefined, { cached: false });
    return codeOf(fetched ?? {});
  }

  try {
    const first = await fetchCode();
    assert.match(first, /mapped/u);
    unlinkSync(installed);
    writeAll({
      parent: installed,
      files
    });
    await server.restart();
    assert.equal(await fetchCode(), first);
  } finally {
    await server.close();
    rmSync(parent, {
      recursive: true,
      force: true
    });
  }
});
