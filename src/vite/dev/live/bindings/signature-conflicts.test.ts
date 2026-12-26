import { describeConflicts, registeredInterfaces, signatureConflicts } from "./signature-conflicts.ts";
import assert from "node:assert/strict";
import { test } from "node:test";

const GUID = "9e365e57-48b2-4160-956f-c7385120bbfc";

function binding(methods: readonly string[]) {
  return `const IID_IThing = WinGuid.parse('${GUID}');
let _cache;
const _IThing = new Proxy({}, {
    get(_target, prop) {
        _cache ??= DynWinRtType.registerInterface(
        "IThing", IID_IThing)
${methods.map(method => `        .addMethod(${method})`).join("\n")};
        return _cache[prop];
    }
});
class Thing {}
`;
}

const GET = "\"get_Host\", new DynWinRtMethodSig().addOut(DynWinRtType.hstring())";
const PORT = "\"get_Port\", new DynWinRtMethodSig().addOut(DynWinRtType.i32())";
const NEXT = "\"get_Next\", new DynWinRtMethodSig().addOut(DynWinRtType.i32())";

function conflictsOf({ before, after }: {
  readonly before: string;
  readonly after: string;
}) {
  return signatureConflicts({
    before: registeredInterfaces(before),
    after: registeredInterfaces(after)
  });
}

test("the methods of an interface are read by its id", () => {
  const found = registeredInterfaces(binding([GET, PORT]));
  assert.deepEqual([...found.keys()], ["9e365e57-48b2-4160-956f-c7385120bbfc"]);
  assert.equal(found.get("9e365e57-48b2-4160-956f-c7385120bbfc")?.methods.length, 2);
});

test("a method added at the end is no conflict", () => {
  assert.deepEqual(
    conflictsOf({
    before: binding([GET, PORT]),
    after: binding([GET, PORT, NEXT])
  }), []
  );
});

test("a changed signature, a removed method and a new order are conflicts", () => {
  const changed = "\"get_Port\", new DynWinRtMethodSig().addOut(DynWinRtType.hstring())";
  const [first] = conflictsOf({
    before: binding([GET, PORT]),
    after: binding([GET, changed])
  });
  assert.equal(first?.slot, 1);
  assert.equal(first?.method, "get_Port");
  assert.equal(first?.name, "IThing");
  assert.equal(
    conflictsOf({
    before: binding([GET, PORT]),
    after: binding([GET])
  }).length, 1
  );
  assert.equal(
    conflictsOf({
    before: binding([GET, PORT]),
    after: binding([PORT, GET])
  }).length, 1
  );
});

test("an interface the new file no longer registers is no conflict", () => {
  assert.deepEqual(
    conflictsOf({
    before: binding([GET]),
    after: "class Thing {}\n"
  }), []
  );
});

test("the reason names the file, the method and the interface", () => {
  const conflicts = conflictsOf({
    before: binding([GET, PORT]),
    after: binding([GET])
  });
  assert.match(
    describeConflicts({
    file: "Thing.js",
    conflicts
  }), /Thing\.js changes method 1 \(get_Port\) of IThing.*until the app is restarted/u
  );
});
