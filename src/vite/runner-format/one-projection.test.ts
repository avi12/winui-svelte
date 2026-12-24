import { manifestFile, versioned } from "./manifest.ts";
import { isBun } from "#src/runtime/runtime-engine.js";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, unlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { pathToFileURL } from "node:url";

const THREAD = "ui";
const ENTRY = "C:/app/threads/ui-thread.ts";
const PROJECTION = path.join("node_modules", "@microsoft", "dynwinrt");
const CHECKOUT_PROJECTION = realpathSync.native(path.join(import.meta.dirname, "..", "..", "..", PROJECTION));
const THREAD_LOADER = pathToFileURL(path.join(import.meta.dirname, "thread.ts")).href;

// A binding as it lies in a version of the package the installed build has never seen
const BINDING = `import { DynWinRtValue } from "@microsoft/dynwinrt";
import { DynComRawPointer } from "@microsoft/dynwinrt/com/unsafe/raw";
export { DynComRawPointer, DynWinRtValue };
`;

// The projection the thread imports itself comes from the build's copy, by the map in its manifest
const CODE = `const own = await __vite_ssr_import__("@microsoft/dynwinrt");
const binding = await __vite_ssr_import__("binding");
Object.defineProperty(__vite_ssr_exports__, "isOneCopy", {
  enumerable: true,
  value: own.DynWinRtValue === binding.DynWinRtValue
});
`;

function writeInstalledApp({ installed, checkout }: {
  readonly installed: string;
  readonly checkout: string;
}) {
  const projection = pathToFileURL(path.join(CHECKOUT_PROJECTION, "dist", "winrt.js")).href;
  const binding = path.join(checkout, "binding.mjs");
  const manifest = versioned({
    entry: ENTRY,
    builtins: [],
    requests: {
      [ENTRY]: ENTRY,
      [`@microsoft/dynwinrt\0${ENTRY}`]: {
        externalize: projection,
        type: "commonjs"
      },
      [`binding\0${ENTRY}`]: {
        externalize: pathToFileURL(binding).href,
        type: "module"
      }
    },
    modules: {
      [ENTRY]: {
        code: CODE,
        id: ENTRY,
        url: ENTRY,
        file: ENTRY
      }
    },
    externals: {
      [projection]: "externals/external-0.mjs"
    }
  });
  mkdirSync(path.join(installed, "runner", "externals"), { recursive: true });
  mkdirSync(path.join(checkout, path.dirname(PROJECTION)), { recursive: true });
  cpSync(CHECKOUT_PROJECTION, path.join(installed, PROJECTION), { recursive: true });
  symlinkSync(CHECKOUT_PROJECTION, path.join(checkout, PROJECTION), "junction");
  writeFileSync(binding, BINDING);
  writeFileSync(path.join(installed, "runner", "externals", "external-0.mjs"), "export * from \"@microsoft/dynwinrt\";\n");
  writeFileSync(
    manifestFile({
      outDirectory: installed,
      thread: THREAD
    }),
    JSON.stringify(manifest)
  );
}

// 0.2.3 and before: an app built with one version, under a dev run of the next, died at the first check
// of an object's class (createDirect3DContext: "the panel has no native object")
test("a file the installed build did not ship shares the build's WinRT projection", { skip: isBun() }, () => {
  const root = realpathSync.native(mkdtempSync(path.join(tmpdir(), "winui one projection ")));
  const installed = path.join(root, "installed");
  const checkout = path.join(root, "checkout");
  writeInstalledApp({
    installed,
    checkout
  });
  const script = `import { loadSwappableThread } from ${JSON.stringify(THREAD_LOADER)};
const { isOneCopy } = await loadSwappableThread({
  thread: ${JSON.stringify(THREAD)},
  folder: ${JSON.stringify(installed)},
  bundled: () => Promise.reject(new Error("the thread ran its bundle"))
});
process.stdout.write(String(isOneCopy));
process.exit(0);
`;
  try {
    const answer = execFileSync(process.execPath, ["--disable-warning=ExperimentalWarning", "--input-type=module", "--eval", script], {
      cwd: import.meta.dirname,
      encoding: "utf8"
    });
    assert.equal(answer, "true");
  } finally {
    unlinkSync(path.join(checkout, PROJECTION));
    rmSync(root, {
      recursive: true,
      force: true
    });
  }
});
