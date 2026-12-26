import { adoptBindings } from "./adopt-bindings.ts";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, before, test } from "node:test";

// Modules written like the generated bindings (a class over a native object, a frozen enum, a destructured constant),
// adopted the way a running window does it.

const cache = createRequire(import.meta.url).cache;
let folder = "";
let counter = 0;

function folderOf(name: string) {
  const made = path.join(folder, name, "dist", "bindings");
  mkdirSync(made, { recursive: true });
  return made;
}

function thing({ word, extra = "", mode = 1 }: {
  readonly word: string;
  readonly extra?: string;
  readonly mode?: number;
}) {
  return `const { IID_Thing } = require('./Ids.js');
class Thing {
    static __cache;
    static _fromNative() { return Object.create(Thing.prototype); }
    static make() { return new Thing(); }
    get name() { return '${word}'; }
    greet() { return 'hello ${word} ' + IID_Thing; }
    sibling() { return Thing._fromNative(); }
${extra}
}
exports.Thing = Thing;
exports.Mode = Object.freeze({ A: ${mode} });
`;
}

function ids(value: string) {
  return `exports.IID_Thing = '${value}';\n`;
}

function write({ root, name, text }: {
  readonly root: string;
  readonly name: string;
  readonly text: string;
}) {
  writeFileSync(path.join(root, name), text);
}

function load({ root, name }: {
  readonly root: string;
  readonly name: string;
}) {
  const file = path.join(root, name);
  return createRequire(file)(file);
}

function same(file: string) {
  return {
    held: file,
    incoming: file
  };
}

before(() => {
  folder = mkdtempSync(path.join(tmpdir(), "winui-adopt-"));
});

after(() => {
  rmSync(folder, {
    recursive: true,
    force: true
  });
  for (const key of Object.keys(cache)) {
    if (key.startsWith(folder)) {
      delete cache[key];
    }
  }
});

function setUp() {
  counter += 1;
  const root = folderOf(`case-${counter}`);
  write({
    root,
    name: "Ids.js",
    text: ids("id1")
  });
  write({
    root,
    name: "Thing.js",
    text: thing({ word: "one" })
  });
  return root;
}

test("an object made before runs the new code, with the same class and the same exports object", () => {
  const root = setUp();
  const exports = load({
     root,
     name: "Thing.js" 
  });
  const old = new exports.Thing();
  const oldClass = exports.Thing;
  write({
    root,
    name: "Thing.js",
    text: thing({ word: "two" })
  });
  const adopted = adoptBindings({
    bindings: [same(path.join(root, "Thing.js"))],
    cache
  });
  assert.equal(old.name, "two");
  assert.equal(old.greet(), "hello two id1");
  const reloaded = load({
     root,
     name: "Thing.js" 
  });
  assert.equal(reloaded, exports);
  assert.equal(exports.Thing, oldClass);
  assert.deepEqual(adopted, [exports]);
});

test("instanceof holds both ways for what the new code makes", () => {
  const root = setUp();
  const exports = load({
     root,
     name: "Thing.js" 
  });
  const old = new exports.Thing();
  write({
    root,
    name: "Thing.js",
    text: thing({ word: "two" })
  });
  adoptBindings({
    bindings: [same(path.join(root, "Thing.js"))],
    cache
  });
  const made = old.sibling();
  const incoming = made.constructor;
  assert.ok(made instanceof exports.Thing, "an object of the new class is an object of the loaded one");
  assert.notEqual(incoming, exports.Thing);
  assert.ok(old instanceof incoming, "an object of the loaded class is an object of the new one");
  assert.ok(exports.Thing.make() instanceof incoming);
  assert.equal(made.name, "two");
});

test("a new member, a dropped member, a frozen enum and a new export reach the loaded module", () => {
  const root = setUp();
  const exports = load({
     root,
     name: "Thing.js" 
  });
  const old = new exports.Thing();
  write({
    root,
    name: "Thing.js",
    text: thing({
      word: "two",
      mode: 7
    }).replace("    greet()", "    shout() { return 'new'; }\n    static get label() { return 'static'; }\n    greet()").replace("    sibling() { return Thing._fromNative(); }\n", "")
      + "exports.Added = 5;\n"
  });
  adoptBindings({
    bindings: [same(path.join(root, "Thing.js"))],
    cache
  });
  assert.equal(old.shout(), "new");
  assert.equal(exports.Thing.label, "static");
  assert.equal(old.sibling, undefined);
  assert.equal(exports.Mode.A, 7);
  assert.equal(exports.Added, 5);
});

test("a file that takes a constant from a changed one runs again with it", () => {
  const root = setUp();
  const exports = load({
     root,
     name: "Thing.js" 
  });
  const old = new exports.Thing();
  write({
    root,
    name: "Ids.js",
    text: ids("id2")
  });
  adoptBindings({
    bindings: [same(path.join(root, "Ids.js")), same(path.join(root, "Thing.js"))],
    cache
  });
  assert.equal(old.greet(), "hello one id2");
  assert.equal(
    load({
     root,
     name: "Ids.js" 
  }).IID_Thing, "id2"
  );
});

test("a file that throws changes nothing and leaves the cache as it was", () => {
  const root = setUp();
  const exports = load({
     root,
     name: "Thing.js" 
  });
  const old = new exports.Thing();
  const keys = Object.keys(cache).toSorted();
  write({
    root,
    name: "Ids.js",
    text: "throw new Error('half written');\n"
  });
  assert.throws(() => adoptBindings({
    bindings: [same(path.join(root, "Thing.js")), same(path.join(root, "Ids.js"))],
    cache
  }), /half written/u);
  assert.equal(old.greet(), "hello one id1");
  assert.deepEqual(Object.keys(cache).toSorted(), keys);
  const reloaded = load({
     root,
     name: "Thing.js" 
  });
  assert.equal(reloaded, exports);
});

test("50 edits keep one class and a chain of the same depth", () => {
  const root = setUp();
  const exports = load({
     root,
     name: "Thing.js" 
  });
  const old = new exports.Thing();
  function depthOf(value: object) {
    let depth = 0;
    for (let next = Object.getPrototypeOf(value); next !== null; next = Object.getPrototypeOf(next)) {
      depth += 1;
    }

    return depth;
  }

  let depth = 0;
  for (let i = 0; i < 50; i += 1) {
    write({
      root,
      name: "Thing.js",
      text: thing({ word: `edit${i}` })
    });
    adoptBindings({
      bindings: [same(path.join(root, "Thing.js"))],
      cache
    });
    const made = old.sibling();
    depth = depth === 0 ? depthOf(made) : depth;
    assert.equal(depthOf(made), depth);
    assert.equal(made.name, `edit${i}`);
  }

  assert.equal(old.name, "edit49");
  const reloaded = load({
     root,
     name: "Thing.js" 
  });
  assert.equal(reloaded, exports);
  assert.deepEqual(Object.getOwnPropertyNames(exports.Thing.prototype).toSorted(), ["constructor", "greet", "name", "sibling"]);
});

test("the files of a package that moved are taken into the classes of the first copy", () => {
  const first = setUp();
  const exports = load({
     root: first,
     name: "Thing.js" 
  });
  const old = new exports.Thing();
  const second = folderOf(`${path.basename(path.dirname(path.dirname(first)))}-moved`);
  write({
    root: second,
    name: "Ids.js",
    text: ids("id3")
  });
  write({
    root: second,
    name: "Thing.js",
    text: thing({ word: "moved" })
  });
  adoptBindings({
    bindings: [{
      held: path.join(first, "Ids.js"),
      incoming: path.join(second, "Ids.js")
    }, {
      held: path.join(first, "Thing.js"),
      incoming: path.join(second, "Thing.js")
    }],
    cache
  });
  assert.equal(old.greet(), "hello moved id3");
  const reloaded = load({
     root: second,
     name: "Thing.js" 
  });
  assert.equal(reloaded, exports, "a later require of the new path gives the loaded module");
});
