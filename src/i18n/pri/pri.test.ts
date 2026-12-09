import "#src/state/test-support/svelte-runes.js";
import type * as PriModule from "#src/i18n/pri/pri.js";
import { initWindowsAppSdk } from "#src/window/bootstrap/bootstrap.js";
import { startSwapHarness } from "#test/support/swap-harness.ts";
import { roInitialize } from "@microsoft/dynwinrt";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, test } from "node:test";

const { createI18n } = await import("#src/i18n/i18n.svelte.js");
const { priResources } = await import("#src/i18n/pri/pri.js");

const MAKEPRI_TIMEOUT_MILLISECONDS = 60_000;
const MAKEPRI = path.join(process.env["ProgramFiles(x86)"] ?? "", "Windows Kits/10/bin/10.0.26100.0/x64/makepri.exe");
const folder = mkdtempSync(path.join(tmpdir(), "winui-svelte-pri-"));

after(() => rmSync(folder, {
  recursive: true,
  force: true
}));

function writeStrings({ language, strings }: {
  language: string;
  strings: Record<string, string>;
}) {
  const target = path.join(folder, "project", "strings", language);
  mkdirSync(target, { recursive: true });
  const entries = Object.entries(strings).map(([name, value]) => `<data name="${name}"><value>${value}</value></data>`);
  writeFileSync(path.join(target, "Resources.resw"), `<?xml version="1.0" encoding="utf-8"?><root>${entries.join("")}</root>`);
}

// makepri asks before it overwrites a file: with no `/o` and no deadline the
// synchronous call would block the runner for good, past `--test-timeout`
function makepri(args: string[]) {
  execFileSync(MAKEPRI, [...args, "/o"], {
    stdio: "ignore",
    timeout: MAKEPRI_TIMEOUT_MILLISECONDS
  });
}

let built: string | undefined;

// Built once: a ResourceManager holds the file it opened
function buildPri() {
  built ??= makeApp();
  return built;
}

function makeApp() {
  roInitialize();
  initWindowsAppSdk();
  writeStrings({
    language: "en-US",
    strings: {
      greeting: "Hello {name}",
      "Title.Text": "Title"
    }
  });
  writeStrings({
    language: "fr-FR",
    strings: {
      greeting: "Bonjour {name}"
    }
  });
  const config = path.join(folder, "priconfig.xml");
  const file = path.join(folder, "app.pri");
  makepri(["createconfig", "/cf", config, "/dq", "en-US"]);
  // The default config splits other languages into files of their own
  writeFileSync(config, readFileSync(config, "utf8").replace(/<packaging>.*<\/packaging>/su, ""));
  makepri(["new", "/pr", path.join(folder, "project"), "/cf", config, "/of", file, "/in", "app"]);
  return file;
}

test("a .pri answers by language, and the catalogs fill what it lacks", { skip: !existsSync(MAKEPRI) }, () => {
  const i18n = createI18n({
    locale: "en-US",
    messages: {
       en: {
       extra: "From the catalog" 
    } 
    },
    resources: priResources({ file: buildPri() })
  });
  assert.equal(i18n.t("greeting", { name: "Ann" }), "Hello Ann");
  assert.equal(i18n.t("Title.Text"), "Title");
  assert.equal(i18n.t("extra"), "From the catalog");
  i18n.locale = "fr-FR";
  assert.equal(i18n.t("greeting", { name: "Ann" }), "Bonjour Ann");
  assert.equal(i18n.t("Title.Text"), "Title");
});

test("a missing file throws", () => {
  assert.throws(() => priResources({ file: path.join(folder, "none.pri") }), /No resource file/u);
});

test("a lookup already made runs the edited code", { skip: !existsSync(MAKEPRI) }, async () => {
  const harness = await startSwapHarness("pri-swap");
  try {
    const source = readFileSync(path.join(import.meta.dirname, "pri.ts"), "utf8");
    const file = harness.write({
      name: "pri.ts",
      code: source
    });
    const swappable = await harness.runner.import<typeof PriModule>(file);
    const lookup = swappable.priResources({ file: buildPri() });
    await harness.settle();
    await harness.edit({
      file,
      code: source.replace("?.valueAsString;", "?.valueAsString.toUpperCase();")
    });
    const title = lookup({
      locale: "en-US",
      key: "Title.Text"
    });
    assert.equal(title, "TITLE");
  } finally {
    await harness.close();
  }
});
