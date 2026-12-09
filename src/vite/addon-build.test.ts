import { buildApp } from "./build.ts";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

// A built app, run from its output folder alone, loads each addon it imports and ships no other.
const SOURCE = fileURLToPath(new URL("../", import.meta.url)).replaceAll("\\", "/");
const ADDONS = {
  barcode: `import { detectCodes } from "${SOURCE}barcode/native.ts";
process.stdout.write(String((await detectCodes({ pixels: new Uint8Array(64), width: 4, height: 4 })).length));`,
  callback: `import { callbackNative } from "${SOURCE}native-callback/native.ts";
process.stdout.write(String(Object.keys(callbackNative()).length > 0 ? 0 : 1));`,
  direct3d: `import { direct3dNative } from "${SOURCE}direct3d/native.ts";
process.stdout.write(String(Object.keys(direct3dNative()).length > 0 ? 0 : 1));`
};

for (const [name, code] of Object.entries(ADDONS)) {
  test(`a built app loads the ${name} addon, and ships only it`, async context => {
    const folder = mkdtempSync(path.join(tmpdir(), "winui-addon-"));
    context.after(() => rmSync(folder, {
      recursive: true,
      force: true,
      maxRetries: 3
    }));
    writeFileSync(path.join(folder, "main.ts"), code);
    const outDirectory = path.join(folder, "output");
    await buildApp({
      root: folder,
      entries: {
        main: "main.ts"
      },
      outDirectory
    });
    const shipped = Object.keys(ADDONS).filter(other => existsSync(path.join(outDirectory, `${other}-native`)));
    assert.deepEqual(shipped, [name]);
    const printed = execFileSync(process.execPath, ["main.js"], {
      cwd: outDirectory,
      encoding: "utf8",
      windowsHide: true
    });
    assert.equal(printed, "0");
  });
}
