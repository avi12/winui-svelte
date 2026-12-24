import { acceptUsing, acceptUsingIn, acceptUsingInEditor } from "./using-syntax.ts";
import type { SvelteCompiler } from "./using-syntax.ts";
import type * as SvelteCompilerModule from "svelte/compiler";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { test } from "node:test";
import { compile, compileModule, parse } from "svelte/compiler";

const COMPONENT = `<script module>
  using shared = open();
</script>
<script>
  let count = $state(0);
  async function read() {
    using file = open();
    await using remote = open();
    for (using each of [open()]) { count += 1; }
    for (await using each of [open()]) { count += 1; }
    const using = 1;
    return using;
  }
</script>
<button onclick={() => { using local = open(); read(); }}>{count}</button>`;
const MODULE = "using shared = open();\nexport async function read() { await using remote = open(); }";
const DECLARATIONS = [
  "using shared = open()",
  "using file = open()",
  "await using remote = open()",
  "for (using each of [open()])",
  "for (await using each of [open()])",
  "using local = open()",
  "const using = 1"
];

function compiled(source: string) {
  return compile(source, {
    filename: "Component.svelte",
    generate: "client"
  }).js.code;
}

test("a component keeps every using it writes, whichever part it is in", () => {
  acceptUsing();
  const code = compiled(COMPONENT);
  for (const declaration of DECLARATIONS) {
    assert.ok(code.includes(declaration), `${declaration} is missing from\n${code}`);
  }
});

test("a typed component and a runes module do too", () => {
  acceptUsing();
  const typed = compiled("<script lang=\"ts\">function read() { using file: Disposable = open(); }</script>");
  assert.match(typed, /using file = open\(\)/u);
  const { js } = compileModule(MODULE, { filename: "store.svelte.js" });
  assert.match(js.code, /^using shared = open\(\);$/mu);
  assert.match(js.code, /await using remote = open\(\)/u);
});

test("a second call changes nothing", () => {
  acceptUsing();
  const before = compiled(COMPONENT);
  assert.equal(acceptUsingIn({ parse }), true);
  assert.equal(compiled(COMPONENT), before);
});

test("reaching the parser leaves nothing behind on Object.prototype", () => {
  acceptUsingIn({ parse });
  assert.equal("options" in {}, false);
});

test("the compiler that svelte-check requires reads them, by either spelling of the drive", () => {
  acceptUsingInEditor();
  const load = createRequire(import.meta.url);
  const file = load.resolve("svelte/compiler");
  for (const drive of [file.charAt(0).toLowerCase(), file.charAt(0).toUpperCase()]) {
    const required: typeof SvelteCompilerModule = load(`${drive}${file.slice(1)}`);
    const { js } = required.compile(COMPONENT, { filename: "Component.svelte" });
    assert.match(js.code, /await using remote = open\(\)/u);
  }
});

class FakeParser {
  static readonly versions: number[] = [];
  declare readonly options: { ecmaVersion: number };

  constructor(ecmaVersion: number) {
    this.options = { ecmaVersion };
  }

  isUsingKeyword() {
    FakeParser.versions.push(this.options.ecmaVersion);
    return true;
  }
}

test("a compiler that asks for a newer ECMAScript keeps its own version", () => {
  const compiler = {
    parse: () => new FakeParser(18).isUsingKeyword()
  } satisfies SvelteCompiler;
  assert.equal(acceptUsingIn(compiler), true);
  FakeParser.versions.length = 0;
  compiler.parse();
  const older = new FakeParser(16);
  older.isUsingKeyword();
  assert.deepEqual(FakeParser.versions, [18, 17]);
  assert.equal(older.options.ecmaVersion, 16);
});

test("a compiler whose parser has no such check is left as it is", () => {
  class OlderParser {
    declare readonly options: { ecmaVersion: number };

    constructor() {
      this.options = { ecmaVersion: 16 };
    }
  }

  assert.equal(acceptUsingIn({ parse: () => new OlderParser() }), false);
});
