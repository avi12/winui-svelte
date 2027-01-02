import { startSwapHarness } from "#test/support/swap-harness.ts";
import assert from "node:assert/strict";
import { after, before, test } from "node:test";

// A module that builds a value from an import: the value is made again when the
// import swaps, and nothing else the module did is done again

let harness: Awaited<ReturnType<typeof startSwapHarness>> | null = null;
let count = 0;

function active() {
  assert.ok(harness !== null);
  return harness;
}

before(async () => {
  harness = await startSwapHarness("derived-reads");
  await active().settle();
});

after(() => harness?.close());

function schemaOf(...keys: readonly string[]) {
  return `export const schema = new Map(${JSON.stringify(keys.map(key => [key, key.length]))});\nexport const names = ${JSON.stringify(keys)};\n`;
}

const LOG = "const log: string[] = [];\nexport const readLog = () => [...log];\n";

// What the modules under test call, which none of the edits change
const HOST = `${LOG}export function note(text: string) { log.push(text); }
export function connect(options?: unknown) { log.push("connect"); return { options }; }
`;

interface Used<TRead> {
  readonly read: () => TRead;
}

// The modules of one test, in files of its own: `SCHEMA` and `HOST` in a source stand for theirs
async function load<TRead = unknown>({ use, schema = schemaOf("idle"), others = {}, runes }: {
  readonly use: string;
  /** A module of runes, which `RUNES` stands for. */
  readonly runes?: string;
  readonly schema?: string;
  readonly others?: Readonly<Record<string, string>>;
}) {
  count += 1;
  const prefix = `derived-${count}-`;
  const { runner, write, edit, settle, lines, logged } = active();
  function named(source: string) {
    return source.replaceAll("\"./RUNES\"", `"./${prefix}runes.svelte.ts"`).replaceAll(/"(?<name>[A-Z]+)"/gu, (_, name: string) => `"./${prefix}${name.toLowerCase()}.ts"`);
  }

  function put({ name, source }: {
    readonly name: string;
    readonly source: string;
  }) {
    return write({
      name: `${prefix}${name}.ts`,
      code: named(source)
    });
  }

  const hostFile = put({
    name: "host",
    source: HOST
  });
  const schemaFile = put({
    name: "schema",
    source: schema
  });
  for (const [name, source] of Object.entries(others)) {
    put({
      name,
      source
    });
  }

  if (runes !== undefined) {
    put({
      name: "runes.svelte",
      source: runes
    });
  }

  const useFile = put({
    name: "use",
    source: use
  });
  // Under Bun the watcher can tell of a file just written while it loads, and a module of a cycle then evaluates twice
  await settle();
  const used = await runner.import<Used<TRead>>(useFile);
  const host = await runner.import<{ readLog: () => readonly string[] }>(hostFile);
  return {
    read: () => used.read(),
    log: () => host.readLog(),
    lines,
    logged,
    schemaFile,
    evaluateSchemaAgain() {
      const [node] = runner.evaluatedModules.getModulesByFile(schemaFile.replaceAll("\\", "/")) ?? [];
      assert.ok(node !== undefined);
      return runner.evaluateAgain(node.url);
    },
    save: (code: string) => edit({
      file: schemaFile,
      code
    }),
    saveUse: (source: string) => edit({
      file: useFile,
      code: named(source)
    })
  };
}

const IMPORTS = "import { schema, names } from \"SCHEMA\";\nimport { connect, note } from \"HOST\";\n";

test("a module that makes a view from a schema and holds a live connection makes only the view again, over several saves", async () => {
  const module = await load({
    use: `${IMPORTS}function createView() {
  const keys: string[] = [];
  for (const key of schema.keys()) {
    keys.push(key);
  }

  return keys;
}

export const view = createView();
const connection = connect();
note("listen");
export const read = () => ({ view, connection });
`
  });
  const { connection } = module.read() as { connection: unknown };
  for (const keys of [["idle", "speaking"], ["idle", "speaking", "muted"], ["muted"]]) {
    await module.save(schemaOf(...keys));
    const now = module.read() as {
       view: unknown;
       connection: unknown 
    };
    assert.deepEqual(now.view, keys);
    assert.equal(now.connection, connection);
  }

  assert.deepEqual(module.log(), ["connect", "listen"]);
});

const LAZY_READS = {
  "an arrow passed to it": "const connection = connect({ onMessage: (key: string) => schema.has(key) });\n",
  "a method passed to it": "const connection = connect({ onMessage(key: string) { return schema.has(key); } });\n",
  "a local function passed to it": "function onMessage(key: string) { return schema.has(key); }\nconst connection = connect(onMessage);\n"
};

for (const [title, source] of Object.entries(LAZY_READS)) {
  test(`a connection is kept when only ${title} reads the import that swapped`, async () => {
    const module = await load({ use: `${IMPORTS}${source}note("evaluated");\nexport const read = () => connection;\n` });
    const connection = module.read();
    await module.save(schemaOf("speaking"));
    assert.equal(module.read(), connection);
    assert.deepEqual(module.log(), ["connect", "evaluated"]);
  });
}

test("two modules that name each other in callbacks only are left alone by a save of what one of them imports", async () => {
  const module = await load({
    use: `${IMPORTS}import { second } from "SECOND";\nexport const first = { at: () => second, keys: [...schema.keys()] };\nnote("first");\nexport const read = () => first.keys;\n`,
    others: {
      second: "import { first } from \"USE\";\nimport { note } from \"HOST\";\nexport const second = { at: () => first };\nnote(\"second\");\n"
    }
  });
  await module.save(schemaOf("speaking"));
  assert.deepEqual(module.read(), ["speaking"]);
  assert.deepEqual(module.log(), ["second", "first"]);
});

const MADE_AGAIN = {
  "a callback inside a local function": "function make() { return [1].map(() => [...schema.keys()]).flat(); }\nexport const view = make();\n",
  "a function inside a local function": "function make() { function inner() { return [...schema.keys()]; }\n const arrow = () => inner();\n return [1].flatMap(() => arrow()); }\nexport const view = make();\n",
  "the constructor of a local class": "class View { keys: string[]; constructor() { this.keys = this.build(); } build() { return [...schema.keys()]; } }\nexport const view = new View().keys;\n",
  "a field of a local class": "class View { keys = [...schema.keys()]; }\nconst made = new View();\nexport const view = made.keys;\n",
  "a method of a local object": "const views = { build() { return [...schema.keys()]; } };\nexport const view = views.build();\n",
  "another value of the module": "const keys = [...schema.keys()];\nfunction make(list: string[]) { return [...list]; }\nexport const view = make(keys);\n",
  "a function that is called where it is written": "export const view = (() => { const keys = schema.keys(); return [...keys]; })();\n",
  "a destructured value": "function make() { return { view: [...schema.keys()] }; }\nexport const { view } = make();\n",
  "a let": "export let view = [...schema.keys()];\n",
  "a spread of an imported list": "export const view = [...names];\n"
};

for (const [title, source] of Object.entries(MADE_AGAIN)) {
  test(`a value is made again when the import that swapped is read by ${title}`, async () => {
    const module = await load({ use: `${IMPORTS}${source}note("evaluated");\nexport const read = () => view;\n` });
    assert.deepEqual(module.read(), ["idle"]);
    await module.save(schemaOf("speaking", "muted"));
    assert.deepEqual(module.read(), ["speaking", "muted"]);
    await module.save(schemaOf("muted"));
    assert.deepEqual(module.read(), ["muted"]);
    assert.deepEqual(module.log(), ["evaluated"]);
  });
}

test("a value made from a member of a namespace import is made again", async () => {
  const module = await load({ use: "import * as schemas from \"SCHEMA\";\nexport const view = [...schemas.schema.keys()];\nexport const all = Object.keys(schemas).length + [...Object.values(schemas)].length;\nexport const read = () => view;\n" });
  await module.save(schemaOf("speaking"));
  assert.deepEqual(module.read(), ["speaking"]);
});

test("a default export made from an import is made again", async () => {
  const module = await load({
    use: "import view from \"SECOND\";\nexport const read = () => view;\n",
    others: {
       second: "import { schema } from \"SCHEMA\";\nexport default [...schema.keys()];\n" 
    }
  });
  await module.save(schemaOf("speaking"));
  assert.deepEqual(module.read(), ["speaking"]);
});

test("a local function that a parameter or an inner declaration shadows is not what the initialiser calls", async () => {
  const module = await load({
    use: `${IMPORTS}function build() { return schema; }
function run(build: () => unknown) { return build(); }
function make() { const build = () => connect(); return build(); }
const first = run(connect);
const second = make();
export const read = () => [first, second, build];
`
  });
  await module.save(schemaOf("speaking"));
  assert.deepEqual(module.log(), ["connect", "connect"]);
});

test("a chain of ten modules, each made from the one before it, is made again to its end", async () => {
  const length = 10;
  const others = Object.fromEntries(Array.from({ length }, (_, i) => [`${String.fromCodePoint(97 + i)}`, `import { value as before } from "${i === 0 ? "SCHEMA" : String.fromCodePoint(64 + i)}";\nexport const value = [...before, ${i}];\n`]));
  const module = await load({
    schema: "export const value = [\"one\"];\n",
    use: "import { value } from \"J\";\nexport const read = () => value[0];\n",
    others
  });
  assert.equal(module.read(), "one");
  await module.save("export const value = [\"two\"];\n");
  assert.equal(module.read(), "two");
});

test("a value two steps from the schema is made once a save, not once for each step", async () => {
  const module = await load({
    use: `${IMPORTS}import { keys } from "SECOND";\nfunction make() { note("made"); return [keys.length, schema.size]; }\nexport const view = make();\nexport const read = () => view;\n`,
    others: {
       second: "import { schema } from \"SCHEMA\";\nexport const keys = [...schema.keys()];\n" 
    }
  });
  await module.save(schemaOf("speaking", "muted"));
  assert.deepEqual(module.read(), [2, 2]);
  assert.deepEqual(module.log(), ["made", "made"]);
});

const KEPT_FOR = {
  "a member of a constant that gained another": ["connect(Mode.IDLE)", "connect({ mode: Mode.IDLE, port: options.server.port })"],
  "a constant written again with the same contents": ["connect(names)", "connect({ ...options.server })", "connect(names.map(name => name.length))"]
};

for (const [title, sources] of Object.entries(KEPT_FOR)) {
  test(`a connection made from ${title} is kept`, async () => {
    function constantsOf(more: string) {
      return `export const Mode = { IDLE: "idle"${more} } as const;
export const names = ["idle", "busy"];
export const options = { server: { port: 1, hosts: ["one"] }${more} };
`;
    }

    const module = await load({
      schema: constantsOf(""),
      use: `import { Mode, names, options } from "SCHEMA";
import { connect } from "HOST";
const connections = ${JSON.stringify(sources)}.length + [Mode, names, options].length;
${sources.map((source, i) => `const connection${i} = ${source};`).join("\n")}
export const read = () => [connections, ${sources.map((_, i) => `connection${i}`).join(", ")}];
`
    });
    await module.save(constantsOf(", BUSY: \"busy\""));
    assert.equal(module.log().length, sources.length);
  });
}

test("a value is made after what it is made from, also when that is in a module that came later", async () => {
  const useOf = (imported: string) => `${IMPORTS}${imported}function make() { note("made"); return [late.length, schema.size]; }
export const view = make();
export const read = () => view;
`;
  const module = await load({
    use: useOf("const late: string[] = [];\n"),
    others: {
       late: "import { schema } from \"SCHEMA\";\nexport const late = [...schema.keys()];\n" 
    }
  });
  await module.saveUse(useOf("import { late } from \"LATE\";\n"));
  assert.deepEqual(module.read(), [1, 1]);
  const before = module.log().length;
  await module.save(schemaOf("speaking", "muted"));
  assert.deepEqual(module.read(), [2, 2]);
  assert.equal(module.log().length, before + 1);
});

test("a variable the app assigned since is its state, and stays what it was given", async () => {
  interface State {
    readonly chosen: string;
    readonly choose: (name: string) => void;
  }

  const useOf = (more: string) => `${IMPORTS}export let chosen = names[0];\nexport const read = () => ({ chosen, choose(name: string) { chosen = name; } });\n${more}`;
  const module = await load<State>({ use: useOf("") });
  await module.save(schemaOf("speaking"));
  assert.equal(module.read().chosen, "speaking");
  module.read().choose("mine");
  await module.save(schemaOf("muted"));
  assert.equal(module.read().chosen, "mine");
  await module.saveUse(useOf("note(\"again\");\n"));
  await module.save(schemaOf("idle"));
  assert.deepEqual(module.log(), ["again"]);
  assert.equal(module.read().chosen, "mine");
});

test("a rune's state is kept, whose first value only came from the import", async () => {
  interface State {
    readonly session: {
       isOpen: boolean;
       first: string 
    };
    readonly count: number;
    readonly add: () => void;
  }

  const module = await load<State>({
    use: "export { read } from \"./RUNES\";\n",
    runes: `${IMPORTS}const session = $state({ first: names[0], isOpen: false });
let count = $state(names.length);
export const read = () => ({ session, count, add() { count += 1; } });
`
  });
  const { session, add } = module.read();
  session.isOpen = true;
  add();
  await module.save(schemaOf("speaking", "muted", "idle"));
  assert.equal(module.read().session, session);
  assert.equal(module.read().session.isOpen, true);
  assert.equal(module.read().count, 2);
});

test("two modules each made from the other are each made again once, whichever is first", async () => {
  const module = await load({
    use: `import { first } from "FIRST";
import { note } from "HOST";
function make() { note("second"); return { peer: first }; }
export const second = make();
export const read = () => second.peer.keys;
`,
    others: {
      first: `${IMPORTS}import { second } from "USE";
function make() { note("first"); return { keys: [...schema.keys()], peer: second }; }
export const first = make();
`
    }
  });
  await module.save(schemaOf("speaking"));
  assert.deepEqual(module.read(), ["speaking"]);
  assert.deepEqual(module.log(), ["first", "second", "first", "second"]);
  await saveUnrelated();
  assert.deepEqual(module.log(), ["first", "second", "first", "second"]);
});

test("a module of a cycle that guards its read of an import not made yet loads, and follows that import later", async () => {
  const module = await load<readonly string[]>({
    use: `import { guarded } from "GUARD";
import { names } from "SCHEMA";
export const own = [...names];
export const isMade = true;
export const read = () => [guarded, ...own];
`,
    others: {
      guard: `import { names } from "SCHEMA";
import { own } from "USE";
function tryRead() { try { return own.join(); } catch { return "none"; } }
export const guarded = globalThis.isNeverSet ? own.join() : tryRead() + names.length;
`
    }
  });
  assert.deepEqual(module.read(), ["none1", "idle"]);
  await module.save(schemaOf("speaking", "muted"));
  assert.deepEqual(module.read(), ["speaking,muted2", "speaking", "muted"]);
});

test("each variable of one declaration is made again on its own", async () => {
  const module = await load<readonly unknown[]>({
    use: `${IMPORTS}export const list = [...schema.keys()], connection = connect("one"), { length } = names, last = list.at(-1);
export const read = () => [list.length, length, last];
`
  });
  await module.save(schemaOf("speaking", "muted"));
  assert.deepEqual(module.read(), [2, 2, "muted"]);
  assert.equal(module.log().length, 1);
});

test("a value its module disposes of stays, with what it set up, and the save's report names it", async () => {
  const module = await load({
    use: `${IMPORTS}const stop = connect([...schema.keys()]);
note("evaluated");
import.meta.hot?.dispose(() => note(String(stop)));
export const view = [...schema.keys()];
export const read = () => view;
`
  });
  await module.save(schemaOf("speaking"));
  assert.deepEqual(module.read(), ["speaking"]);
  assert.deepEqual(module.log(), ["connect", "evaluated"]);
  await module.logged(/not swapped: stop of .*made from an import that changed/u);
});

// A module none of the others names, and a save of it
async function saveUnrelated() {
  count += 1;
  const { edit, write, runner, settle } = active();
  const file = write({
    name: `derived-${count}-unrelated.ts`,
    code: "export const one = 1;\n"
  });
  await runner.import(file);
  await settle();
  await edit({
    file,
    code: "export const one = 2;\n"
  });
}

test("a binding the app itself changes does not make a value again at the save of another module", async () => {
  const module = await load({
    schema: "export let token = 1;\nexport function renew() { token += 1; }\n",
    use: "import { token, renew } from \"SCHEMA\";\nimport { connect } from \"HOST\";\nconst connection = connect(token);\nexport const read = () => { renew(); return connection; };\n"
  });
  module.read();
  await saveUnrelated();
  assert.deepEqual(module.log(), ["connect"]);
});

test("a module that swapped outside an update is followed by the next one", async () => {
  const module = await load({
    schema: "const turn = { count: 0 };\nexport const names = [`turn ${Reflect.set(globalThis, \"turns\", Number(Reflect.get(globalThis, \"turns\") ?? 0) + 1) && Reflect.get(globalThis, \"turns\")}`, turn.count];\n",
    use: "import { names } from \"SCHEMA\";\nexport const view = [...names];\nexport const read = () => view;\n"
  });
  const first = module.read();
  await module.evaluateSchemaAgain();
  assert.deepEqual(module.read(), first);
  await saveUnrelated();
  assert.notDeepEqual(module.read(), first);
});

test("after a value was made again in place, an edit of its own module keeps it, with what the app did to its variables", async () => {
  function useOf(version: string) {
    return `${IMPORTS}function make() { note("made"); return [...schema.keys()]; }
export const view = make();
export let chosen = schema.size;
export function choose(size: number) { chosen = size; }
export const read = () => ({ view, chosen, choose, version: "${version}" });
`;
  }

  interface State {
    readonly view: unknown;
    readonly chosen: number;
    readonly choose: (size: number) => void;
    readonly version: string;
  }

  const module = await load<State>({ use: useOf("one") });
  await module.save(schemaOf("speaking", "muted"));
  const { view, chosen, choose } = module.read();
  assert.equal(chosen, 2);
  choose(7);
  await module.saveUse(useOf("two"));
  assert.equal(module.read().version, "two");
  assert.equal(module.read().view, view);
  assert.equal(module.read().chosen, 7);
  assert.deepEqual(module.log(), ["made", "made"]);
});

test("a value that cannot be made again keeps what it was and the save is reported once; a fix on either side makes it again", async () => {
  function useOf(isTolerant: boolean) {
    return `${IMPORTS}function make() { if (schema.has("broken") && !${isTolerant}) { throw new Error("no view of it"); } return [...schema.keys()]; }
export const view = make();
export const other = [...schema.keys()];
export const read = () => [view, other];
`;
  }

  const module = await load({ use: useOf(false) });
  await module.save(schemaOf("broken"));
  assert.deepEqual(module.read(), [["idle"], ["broken"]]);
  await module.logged(/not swapped: view of .*no view of it/u);
  await module.saveUse(useOf(true));
  assert.deepEqual(module.read(), [["broken"], ["broken"]]);
  await module.saveUse(useOf(false).replace("const other", "const other /* as it was */"));
  await module.save(schemaOf("speaking"));
  assert.deepEqual(module.read(), [["speaking"], ["speaking"]]);
  await active().settle();
  assert.equal(module.lines.filter(line => line.includes("not swapped: view of")).length, 1);
});

test("two saves within a moment leave the value made from the last", async () => {
  const module = await load({ use: `${IMPORTS}export const view = [...schema.keys()];\nexport const read = () => view;\n` });
  const { write } = active();
  const first = module.save(schemaOf("speaking"));
  await new Promise(resolve => setTimeout(resolve, 5));
  write({
    name: module.schemaFile.split(/[\\/]/u).at(-1) ?? "",
    code: schemaOf("speaking", "muted")
  });
  await first;
  const deadline = Date.now() + 15_000;
  while (JSON.stringify(module.read()) !== JSON.stringify(["speaking", "muted"]) && Date.now() < deadline) {
    await new Promise(resolve => setTimeout(resolve, 20));
  }

  assert.deepEqual(module.read(), ["speaking", "muted"]);
});
