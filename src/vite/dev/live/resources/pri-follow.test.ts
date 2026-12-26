import { initWindowsAppSdk } from "#src/window/bootstrap/bootstrap.js";
import { roInitialize } from "@microsoft/dynwinrt";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, test } from "node:test";

const { followPri, reopenPri, resourceLine } = await import("./pri-follow.ts");

const MAKEPRI_TIMEOUT_MILLISECONDS = 60_000;
const MAKEPRI = path.join(process.env["ProgramFiles(x86)"] ?? "", "Windows Kits/10/bin/10.0.26100.0/x64/makepri.exe");
const folder = mkdtempSync(path.join(tmpdir(), "winui-svelte-pri-follow-"));
const file = path.join(folder, "app.pri");
const config = path.join(folder, "priconfig.xml");

after(() => rmSync(folder, {
  recursive: true,
  force: true
}));

// makepri asks before it overwrites a file: with no `/o` the synchronous call would block the runner for good
function makepri(args: string[]) {
  execFileSync(MAKEPRI, [...args, "/o"], {
    stdio: "ignore",
    timeout: MAKEPRI_TIMEOUT_MILLISECONDS
  });
}

function buildPri(greeting: string) {
  const target = path.join(folder, "project", "strings", "en-US");
  mkdirSync(target, { recursive: true });
  writeFileSync(path.join(target, "Resources.resw"), `<?xml version="1.0" encoding="utf-8"?><root><data name="greeting"><value>${greeting}</value></data></root>`);

  if (!existsSync(config)) {
    makepri(["createconfig", "/cf", config, "/dq", "en-US"]);
    writeFileSync(config, readFileSync(config, "utf8").replace(/<packaging>.*<\/packaging>/su, ""));
  }

  makepri(["new", "/pr", path.join(folder, "project"), "/cf", config, "/of", file, "/in", "app"]);
}

function greetingOf(manager: ReturnType<ReturnType<typeof followPri>["current"]>) {
  return manager.mainResourceMap.tryGetSubtree("Resources")?.tryGetValueWithContext("greeting", manager.createResourceContext())?.valueAsString;
}

test("a followed .pri can be built again while open, and reads the new value after reopenPri", { skip: !existsSync(MAKEPRI) }, () => {
  roInitialize();
  initWindowsAppSdk();
  buildPri("one");
  const followed = followPri(file);
  let reopened = 0;
  followed.onReopened(() => {
    reopened += 1;
  });
  assert.equal(greetingOf(followed.current()), "one");
  // The file itself is not held open: makepri overwrites it
  buildPri("two");
  assert.equal(greetingOf(followed.current()), "one");
  assert.equal(reopenPri(file), 1);
  assert.equal(greetingOf(followed.current()), "two");
  assert.equal(reopened, 1);
  followed.close();
  assert.equal(reopenPri(file), 0);
});

test("a rebuilt .pri with no reader says the next reader opens the new file", () => {
  assert.match(resourceLine("C:/nowhere/unread.pri"), /the next reader opens the new file/u);
});
