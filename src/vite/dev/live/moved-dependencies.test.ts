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
