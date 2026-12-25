import { heldFile, heldFolder, holdPackage, isHeldCopy, isHeldWhole } from "./held-package.ts";
import { removeFolder } from "#test/support/remove-folder.ts";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";

// A copy of the version that runs serves the files a thread loads late, though an install replaced them.

function installed() {
  const app = realpathSync.native(mkdtempSync(path.join(tmpdir(), "winui-held-")));
  const modulesFolder = path.join(app, "node_modules");
  const root = path.join(modulesFolder, "svelte");
  mkdirSync(path.join(root, "src", "internal"), { recursive: true });
  writeFileSync(
    path.join(root, "package.json"), JSON.stringify({
    name: "svelte",
    version: "5.58.0"
  })
  );
  writeFileSync(path.join(root, "src", "index.js"), "export const version = \"5.58.0\";\n");
  writeFileSync(path.join(root, "src", "internal", "late.js"), "export const late = \"old\";\n");
  writeFileSync(path.join(root, "src", "types.d.ts"), "export {};\n");
  return {
    app,
    modulesFolder,
    root,
    target: heldFolder({
      modulesFolder,
      name: "svelte",
      version: "5.58.0"
    })
  };
}

test("a hard linked copy keeps the old content when an install replaces the file, and leaves out types", async () => {
  const { app, root, target } = installed();
  try {
    assert.equal(
      await holdPackage({
      source: root,
      target,
      isLinked: false
    }), true
    );
    assert.equal(isHeldCopy(target), true);
    assert.equal(isHeldWhole(target), true);
    // How a package manager replaces a file: another file takes its name
    const late = path.join(root, "src", "internal", "late.js");
    rmSync(late);
    writeFileSync(late, "export const late = \"new\";\n");
    const kept = heldFile({
      folder: target,
      name: path.join("src", "internal", "late.js")
    });
    assert.ok(kept !== undefined);
    assert.match(readFileSync(kept, "utf8"), /old/u);
    assert.equal(
      heldFile({
      folder: target,
      name: path.join("src", "types.d.ts")
    }), undefined
    );
    // Made once per version
    assert.equal(
      await holdPackage({
      source: root,
      target,
      isLinked: false
    }), false
    );
  } finally {
    await removeFolder(app);
  }
});

test("a copy of a linked package is a real copy, and a file written in place under a hard link is not trusted", async () => {
  const { app, root, target } = installed();
  const linkedTarget = `${target}-linked`;
  try {
    await holdPackage({
      source: root,
      target,
      isLinked: false
    });
    await holdPackage({
      source: root,
      target: linkedTarget,
      isLinked: true
    });
    const index = path.join(root, "src", "index.js");
    // A build that writes in place, at another size
    writeFileSync(index, "export const version = \"5.58.1-longer\";\n");
    const name = path.join("src", "index.js");
    assert.equal(
      heldFile({
      folder: target,
      name
    }), undefined
    );
    const copied = heldFile({
      folder: linkedTarget,
      name
    });
    assert.ok(copied !== undefined);
    assert.match(readFileSync(copied, "utf8"), /5\.58\.0/u);
  } finally {
    await removeFolder(app);
  }
});

test("a copy that is not whole is not read", async () => {
  const { app, target } = installed();
  try {
    mkdirSync(target, { recursive: true });
    assert.equal(isHeldWhole(target), false);
    assert.equal(
      heldFile({
      folder: target,
      name: "package.json"
    }), undefined
    );
  } finally {
    await removeFolder(app);
  }
});
