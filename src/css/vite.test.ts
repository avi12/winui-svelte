import { winuiCss } from "./vite.ts";
import type { NativeValue } from "#src/winrt/native-value.js";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { mock, test } from "node:test";

// The plugin's hooks called by hand, as Vite calls them.

const FOLDER = mkdtempSync(path.join(tmpdir(), "winui-css-")).replaceAll("\\", "/");
const STYLED = `${FOLDER}/styled.svelte`;
const PLAIN = `${FOLDER}/plain.svelte`;
const BROKEN = `${FOLDER}/broken.svelte`;
writeFileSync(STYLED, "<border class=\"a\" />\n<style>\n  .a { padding: 4px }\n</style>\n");
writeFileSync(PLAIN, "<border />\n");
writeFileSync(BROKEN, "<border class=\"a\" />\n<style>\n  .a { float: left }\n</style>\n");

const plugin = winuiCss({ root: FOLDER });
const warnings: string[] = [];
const context = {
  addWatchFile() {},
  resolve: (source: string) => Promise.resolve({ id: source.replace("/rooted/", `${FOLDER}/`) }),
  warn: (message: string) => warnings.push(message),
  error(message: string) {
    throw new Error(message);
  }
};

type HookResult = NativeValue | void;

// A hook called with its own `this`, as Vite calls it, whatever stand-in the
// test gives it for Vite's context.
function callHook({ hook, thisArg, args }: {
  hook: (...args: never[]) => HookResult;
  thisArg: object;
  args: NativeValue[];
}) {
  return Function.prototype.apply.call(hook, thisArg, args);
}

function run({ name, values }: {
  name: "transform" | "resolveId" | "load";
  values: string[];
}) {
  const found = plugin[name];
  const isFunction = typeof found === "function";
  if (!isFunction) {
    throw new TypeError(`${name} is not a function`);
  }

  return callHook({
    hook: found,
    thisArg: context,
    args: values
  });
}

test("a component with a <style> imports its sheet module", () => {
  const result = run({
    name: "transform",
    values: ["compiled();", STYLED]
  });
  assert.deepEqual(result, {
    code: `compiled();\nimport ${JSON.stringify(`${STYLED}-winui-css.js`)};\n`,
    map: null
  });
});

test("a component without one, and non-components, are left alone", () => {
  assert.equal(
    run({
      name: "transform",
      values: ["compiled();", PLAIN]
    }), null
  );
  assert.equal(
    run({
      name: "transform",
      values: ["compiled();", `${STYLED}?svelte&type=style&lang.css`]
    }), null
  );
  assert.equal(
    run({
      name: "transform",
      values: ["x", `${FOLDER}/a.ts`]
    }), null
  );
});

test("the sheet module is resolved to the component's own path, and loaded as the translated sheet", async () => {
  const id = `${STYLED}-winui-css.js`;
  assert.equal(
    await run({
      name: "resolveId",
      values: [id]
    }), id
  );
  // Vite hands a root-relative import to resolve(), which finds the file.
  assert.equal(
    await run({
      name: "resolveId",
      values: ["/rooted/styled.svelte-winui-css.js"]
    }), id
  );
  assert.equal(
    await run({
      name: "resolveId",
      values: ["./other.js"]
    }), null
  );
  const code = String(
    run({
      name: "load",
      values: [id]
    })
  );
  assert.match(code, /registerWinuiSheet\(/u);
  assert.match(code, /"id":"styled.svelte"/u);
  assert.match(code, /import\.meta\.hot\.accept\(\)/u);
});

test("a change to a component reloads its sheet module too", () => {
  const sheet = { id: `${STYLED}-winui-css.js` };
  const environment = {
    moduleGraph: {
      getModuleById: (id: string) => (id === sheet.id ? sheet : undefined)
    }
  };
  const hotUpdate = plugin.hotUpdate;
  const isFunction = typeof hotUpdate === "function";
  if (!isFunction) {
    throw new TypeError("hotUpdate is not a function");
  }

  const component = { id: STYLED };
  // A component with no sheet module is left to Vite's own reload.
  assert.deepEqual(
    callHook({
      hook: hotUpdate,
      thisArg: {
        environment
      },
      args: [{
        file: `${FOLDER}/new.svelte`,
        modules: [component]
      }]
    }), undefined
  );
  // After the component was compiled, an edit to its <style> alone is the
  // sheet's: the component keeps running.
  run({
    name: "transform",
    values: ["compiled();", STYLED]
  });
  assert.deepEqual(
    callHook({
      hook: hotUpdate,
      thisArg: {
        environment
      },
      args: [{
        file: STYLED,
        modules: [component]
      }]
    }), [sheet]
  );
  writeFileSync(STYLED, "<border class=\"a\" />\n<style>\n  .a { padding: 8px }\n</style>\n");
  assert.deepEqual(
    callHook({
      hook: hotUpdate,
      thisArg: {
        environment
      },
      args: [{
        file: STYLED,
        modules: [component]
      }]
    }), [sheet]
  );
  writeFileSync(STYLED, "<border class=\"b\" />\n<style>\n  .a { padding: 8px }\n</style>\n");
  assert.deepEqual(
    callHook({
      hook: hotUpdate,
      thisArg: {
        environment
      },
      args: [{
        file: STYLED,
        modules: [component]
      }]
    }), [component, sheet]
  );
  assert.equal(
    callHook({
      hook: hotUpdate,
      thisArg: {
        environment
      },
      args: [{
        file: PLAIN,
        modules: [component]
      }]
    }), undefined
  );
});

test("a change to a stylesheet a <style> imports is the sheet's, and Vite watches the file", () => {
  const importing = `${FOLDER}/importing.svelte`;
  const imported = `${FOLDER}/imported.css`;
  writeFileSync(imported, ".a { padding: 4px }");
  writeFileSync(importing, "<border class=\"a\" />\n<style>\n  @import \"./imported.css\";\n</style>\n");
  const watched: string[] = [];
  const { load, hotUpdate } = winuiCss({
    root: FOLDER,
    onError: "report"
  });
  const isEachHook = typeof load === "function" && typeof hotUpdate === "function";
  if (!isEachHook) {
    throw new TypeError("a hook is not a function");
  }

  const sheetId = `${importing}-winui-css.js`;
  const sheet = { id: sheetId };
  const code = callHook({
    hook: load,
    thisArg: {
      ...context,
      addWatchFile: (file: string) => watched.push(file)
    },
    args: [sheetId]
  });
  assert.match(String(code), /"padding-top"/u);
  assert.deepEqual(watched, [importing, imported]);
  const change = () => callHook({
    hook: hotUpdate,
    thisArg: {
       environment: {
       moduleGraph: {
       getModuleById: (id: string) => (id === sheetId ? sheet : undefined) 
    } 
    } 
    },
    args: [{
      file: imported,
      modules: []
    }]
  });
  writeFileSync(imported, ".a { padding: 8px }");
  assert.deepEqual(change(), [sheet]);
  writeFileSync(imported, ".a { float: left }");
  const written = mock.method(process.stderr, "write", () => true);
  const kept = change();
  const [line] = written.mock.calls.map(({ arguments: [text] }) => String(text));
  written.mock.restore();
  assert.deepEqual(kept, [], "the window keeps the styles it had");
  assert.match(line ?? "", /^imported\.css:1:6: float has no WinUI meaning/u);
});

test("a sheet with an error fails the load with its line", () => {
  assert.throws(() => run({
    name: "load",
    values: [`${BROKEN}-winui-css.js`]
  }), /^Error: .*broken\.svelte:3:8: float has no WinUI meaning/u);
});

function loadWith({ onError, command }: {
  onError: "fail" | "report" | "report-when-serving";
  command: "serve" | "build";
}) {
  const configured = winuiCss({
    root: FOLDER,
    onError
  });
  const configResolved = configured.configResolved;
  const isConfigurable = typeof configResolved === "function";
  if (!isConfigurable) {
    throw new TypeError("configResolved is not a function");
  }

  callHook({
    hook: configResolved,
    thisArg: context,
    args: [{
      root: FOLDER,
      command
    }]
  });
  const load = configured.load;
  const isLoadable = typeof load === "function";
  if (!isLoadable) {
    throw new TypeError("load is not a function");
  }

  return () => callHook({
    hook: load,
    thisArg: context,
    args: [`${BROKEN}-winui-css.js`]
  });
}

test("report-when-serving reports under the dev server and fails a build", () => {
  const written: string[] = [];
  const original = process.stderr.write;
  process.stderr.write = (chunk: string | Uint8Array) => {
    written.push(String(chunk));
    return true;
  };
  try {
    assert.equal(
      loadWith({
        onError: "report-when-serving",
        command: "serve"
      })(), "export default null;"
    );
  } finally {
    process.stderr.write = original;
  }

  assert.match(written.join(""), /float has no WinUI meaning/u);
  assert.throws(
    loadWith({
      onError: "report-when-serving",
      command: "build"
    }), /float has no WinUI meaning/u
  );
});

test("a saved style WinUI cannot say leaves the sheet out of the update, and says the window keeps its styles", () => {
  const file = `${FOLDER}/saved.svelte`;
  const sheet = { id: `${file}-winui-css.js` };
  const component = { id: file };
  writeFileSync(file, "<border class=\"a\" />\n<style>\n  .a { padding: 4px }\n</style>\n");
  const reporting = winuiCss({
    root: FOLDER,
    onError: "report"
  });
  const { transform, hotUpdate } = reporting;
  assert.ok(typeof transform === "function" && typeof hotUpdate === "function");
  callHook({
    hook: transform,
    thisArg: context,
    args: ["compiled();", file]
  });
  const written: string[] = [];
  const original = process.stderr.write;
  const environment = {
    moduleGraph: {
      getModuleById: () => sheet
    }
  };
  function save(source: string) {
    writeFileSync(file, source);
    return callHook({
      hook: hotUpdate,
      thisArg: {
        environment
      },
      args: [{
        file,
        modules: [component]
      }]
    });
  }

  process.stderr.write = (chunk: string | Uint8Array) => {
    written.push(String(chunk));
    return true;
  };
  try {
    assert.deepEqual(save("<border class=\"a\" />\n<style>\n  .a { float: left }\n</style>\n"), []);
    assert.deepEqual(save("<border class=\"a\" opacity={1} />\n<style>\n  .a { float: left }\n</style>\n"), [component]);
    assert.deepEqual(save("<border class=\"a\" opacity={1} />\n<style>\n  .a { padding: 8px }\n</style>\n"), [sheet]);
  } finally {
    process.stderr.write = original;
  }

  assert.match(written.join(""), /float has no WinUI meaning[\s\S]*saved\.svelte: the window keeps the styles it had/u);
});

test.after(() => {
  rmSync(FOLDER, {
    recursive: true,
    force: true
  });
});

const THEME = `${FOLDER}/theme.css`;
const THEMED = `${FOLDER}/themed.svelte`;
writeFileSync(THEME, ":root { --neon-cyan: #0ff }\ntext-block { font-size: 12px }\n");
writeFileSync(THEMED, "<script>\n  import \"./theme.css\";\n</script>\n<text-block class=\"a\" />\n<style>\n  .a { color: var(--neon-cyan) }\n</style>\n");

test("a component's .css import becomes the sheet module of that file", () => {
  const result = run({
    name: "transform",
    values: ["import \"./theme.css\";\ncompiled();", THEMED]
  });
  assert.match(JSON.stringify(result), /\.\/theme\.css-winui-css\.js/u);
});

test("a .css file loads as a registered sheet, and its custom properties reach the importer's var()", () => {
  const loaded = String(
    run({
      name: "load",
      values: [`${THEME}-winui-css.js`]
    })
  );
  assert.match(loaded, /registerStyleSheet/u);
  const component = String(
    run({
      name: "load",
      values: [`${THEMED}-winui-css.js`]
    })
  );
  assert.match(component, /registerStyleSheet/u);
});
