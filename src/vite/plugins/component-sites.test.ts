import { componentSites } from "#src/vite/plugins/component-sites.js";
import { rewriteStates } from "#src/vite/plugins/component-state/rewrite.js";
import assert from "node:assert/strict";
import { SourceMap } from "node:module";
import { test } from "node:test";
import { compile, compileModule } from "svelte/compiler";
import { parseAst } from "vite";

function rewritten({ code, isComponent }: { code: string; isComponent: boolean }) {
  return rewriteStates({
    code,
    program: parseAst(code),
    id: "C:/app/File.svelte",
    runtimeImport: "keep.js",
    isComponent
  });
}

function componentOf(script: string) {
  const { js } = compile(`<script>\n${script}\n</script>\n`, {
    dev: true,
    hmr: true,
    filename: "File.svelte",
    experimental: {
       async: true 
    }
  });
  return js.code;
}

function keptLabels(code: string) {
  return [...code.matchAll(/\$\$keepState\(\{ runtime: \$\.push, "label":"([^"]+)"/gu)].map(([, label]) => label);
}

test("the components a template writes are listed where Svelte says they are", () => {
  const markup = "<Panel>\n  {#each [1] as item}<Row {item} />{/each}\n  {#snippet flyout()}<menu.Item />{/snippet}\n</Panel>\n";
  assert.deepEqual(componentSites(markup).map(([line, column, tag]) => [line, column, tag]), [
    [1, 0, "Panel"],
    [2, 21, "Row"],
    [3, 21, "menu.Item"]
  ]);
  const { js } = compile(markup, {
    dev: true,
    filename: "File.svelte"
  });
  for (const [line, column] of componentSites(markup)) {
    assert.match(js.code, new RegExp(`'component',\\s*File,\\s*${line},\\s*${column},`, "u"));
  }
});

test("each $state and $state.raw of a component goes through the swap, and one that awaits does not", () => {
  const code = componentOf("let count = $state(0); let raw = $state.raw({}); const list = $state([]); let late = $state(await given()); let twice = $derived(count * 2);\nexport function change() { count = 1; raw = {}; late = 2; return twice; }");
  assert.deepEqual(
    keptLabels(
                     rewritten({
    code,
    isComponent: true
  })?.code ?? ""
                   ), ["count", "raw", "list"]
  );
});

test("a destructured $state has the initialiser it was taken from in its signature", () => {
  const signatures = ["{ size: 1 }", "{ size: 2 }"].map(initialiser => {
    const code = componentOf(`let { size } = $state(${initialiser});\nexport function change() { size += 1; }`);
    return /"label":"size","signature":"([^"]+)"/u.exec(
             rewritten({
      code,
      isComponent: true
    })?.code ?? ""
           )?.[1];
  });
  assert.ok(signatures[0] !== undefined);
  assert.notEqual(signatures[0], signatures[1]);
});

test("a runes module's own state is left to the hot swap, and its functions' and classes' goes through this one", () => {
  const { js: { code } } = compileModule("let total = $state(0);\nexport class Timer { left = $state(1); }\nexport function spin(given) { let angle = $state(given); return { turn() { angle += 1; total += 1; } }; }", {
    dev: true,
    filename: "File.svelte.js"
  });
  const result = rewritten({
    code,
    isComponent: false
  })?.code ?? "";
  assert.deepEqual(keptLabels(result), ["Timer.left", "angle"]);
  assert.match(result, /"label":"angle"[^}]*"isParameterised":true/u);
  assert.doesNotMatch(result, /"label":"Timer\.left"[^}]*"isParameterised"/u);
});

test("a module with no state is left alone, and the rewrite's source map points at what it moved", () => {
  assert.equal(
    rewritten({
    code: "export const value = 1;\n",
    isComponent: false
  }), null
  );
  const code = componentOf("let count = $state(4321);\nexport function change() { count += 1; }");
  const result = rewritten({
    code,
    isComponent: true
  });
  assert.ok(result !== null);
  const lines = result.code.split("\n");
  const line = lines.findIndex(text => text.includes("4321"));
  const column = lines[line]?.indexOf("$.state(4321)") ?? -1;
  const entry = new SourceMap({
    ...result.map,
    file: "",
    sourceRoot: ""
  }).findEntry(line, column);
  assert.ok("originalLine" in entry);
  const original = code.split("\n")[entry.originalLine] ?? "";
  assert.equal(original.slice(entry.originalColumn, entry.originalColumn + "$.state".length), "$.state");
});
