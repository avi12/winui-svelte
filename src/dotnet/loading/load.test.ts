import {
  DotnetContractMismatch,
  DotnetPackageMissing,
  DotnetRuntimeMissing,
  DotnetUnsupportedHost
} from "#src/dotnet/loading/errors.js";
import { loadDotnetHost } from "#src/dotnet/loading/load.js";
import type { DotnetEnvironment } from "#src/dotnet/loading/load.js";
import assert from "node:assert/strict";
import { test } from "node:test";

const METHODS = [
  "CreateMetadataProvider",
  "LoadLibrary",
  "Describe",
  "Create",
  "SetProperty",
  "SetElement",
  "Subscribe",
  "Unsubscribe",
  "SetPanelLayout",
  "SetRepeaterLayout",
  "ReplaceLibrary"
];
const Host = Object.fromEntries(METHODS.map(name => [name, () => name]));

function environmentOf(overrides: Partial<DotnetEnvironment> = {}) {
  const environment: DotnetEnvironment = {
    versions: {},
    variables: {},
    assertArmed() {},
    importModule: async () => ({
      default: {
        load() {},
        WinuiSvelte: {
           Dotnet: {
           Host 
        } 
        }
      }
    }),
    ...overrides
  };
  return environment;
}

function load(environment: DotnetEnvironment) {
  return loadDotnetHost({
    hostAssembly: "C:\\host.dll",
    environment
  });
}

function failingImport(error: Error) {
  return environmentOf({ importModule: () => Promise.reject(error) });
}

test("returns the host class", async () => {
  assert.equal(await load(environmentOf()), Host);
});

test("checks that the exit is armed before anything is imported", async () => {
  const environment = environmentOf({
    assertArmed() {
      throw new Error("not armed");
    },
    importModule: () => assert.fail("imported")
  });
  await assert.rejects(load(environment), /not armed/u);
});

test("refuses Electron", async () => {
  const environment = environmentOf({
    versions: {
      electron: "45.0.0"
    }
  });
  await assert.rejects(load(environment), DotnetUnsupportedHost);
});

test("tells a missing package from a missing runtime", async () => {
  const missing = Object.assign(new Error("Cannot find package 'node-api-dotnet'"), { code: "ERR_MODULE_NOT_FOUND" });
  await assert.rejects(load(failingImport(missing)), DotnetPackageMissing);
  await assert.rejects(load(failingImport(new Error("hostfxr not found"))), DotnetRuntimeMissing);
});

test("refuses an assembly without the host class", async () => {
  function loadNothing() {}

  async function importModule() {
    return {
      default: {
        load: loadNothing
      }
    };
  }

  await assert.rejects(load(environmentOf({ importModule })), DotnetContractMismatch);
});

test("runtimeFolder points DOTNET_ROOT at the app's own runtime before the import", async () => {
  const variables: Record<string, string | undefined> = {};
  let rootAtImport: string | undefined;
  await loadDotnetHost({
    hostAssembly: "host.dll",
    runtimeFolder: "app-dotnet",
    environment: environmentOf({
      variables,
      async importModule() {
        rootAtImport = variables["DOTNET_ROOT"];
        return environmentOf().importModule("");
      }
    })
  });
  assert.equal(rootAtImport, "app-dotnet");
});

test("without runtimeFolder DOTNET_ROOT is left alone", async () => {
  const variables: Record<string, string | undefined> = { DOTNET_ROOT: "kept" };
  await loadDotnetHost({
    hostAssembly: "host.dll",
    environment: environmentOf({ variables })
  });
  assert.equal(variables["DOTNET_ROOT"], "kept");
});
