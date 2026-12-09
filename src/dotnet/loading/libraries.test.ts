import type { DotnetHost } from "#src/dotnet/host/contract.js";
import { DotnetContractMismatch } from "#src/dotnet/loading/errors.js";
import { createDotnetLibraries } from "#src/dotnet/loading/libraries.js";
import assert from "node:assert/strict";
import { test } from "node:test";

// Layouts are covered by test/interaction/custom-controls.test.ts.
function ignore() {}

function librariesOf(description: string) {
  const calls: string[][] = [];
  function record(...values: string[]) {
    calls.push(values);
  }

  function unsubscribe() {}

  function one() {
    return 1;
  }

  function providerAddress() {
    return "1";
  }

  function loadAssembly(path: string) {
    record("load", path);
  }

  function describeAssembly() {
    return description;
  }

  function createAddress() {
    return "42";
  }

  function refuse() {
    return false;
  }

  const host: DotnetHost = {
    CreateMetadataProvider: providerAddress,
    LoadLibrary: loadAssembly,
    Describe: describeAssembly,
    Create: createAddress,
    SetProperty: record,
    SetElement: record,
    Subscribe: one,
    Unsubscribe: unsubscribe,
    SetPanelLayout: ignore,
    SetRepeaterLayout: ignore,
    ReplaceLibrary: refuse
  };
  const libraries = createDotnetLibraries({
    host,
    pointers: {
      adopt: address => ({ address }),
      lend: (element, use) => use(element.address)
    }
  });
  return {
    libraries,
    calls
  };
}

test("creates a control and sends values as JSON, elements as addresses", () => {
  const { libraries, calls } = librariesOf("");
  const control = libraries.create("Library.Gauge");
  control.setProperty({
    property: "Title",
    value: "a"
  });
  control.setElement({
    property: "Content",
    child: {
       address: "43" 
    }
  });
  assert.deepEqual(control.element, { address: "42" });
  assert.deepEqual(calls, [["42", "Title", "\"a\""], ["42", "Content", "43"]]);
});

test("validates a library's description", () => {
  const valid = "{\"assembly\":\"Library\",\"controls\":[]}";
  assert.deepEqual(librariesOf(valid).libraries.loadLibrary("C:\\a.dll"), {
    assembly: "Library",
    controls: []
  });
  assert.throws(() => librariesOf("{}").libraries.loadLibrary("C:\\a.dll"), DotnetContractMismatch);
});
