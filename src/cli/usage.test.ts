import { askedUsage, splitAppArguments, usageOf, Verb } from "./usage.ts";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";

const BIN = path.join(import.meta.dirname, "bin.ts");

function winui(words: readonly string[]) {
  return spawnSync(process.execPath, ["--disable-warning=ExperimentalWarning", BIN, ...words], {
    // No app is here, so a verb that ran would fail
    cwd: tmpdir(),
    encoding: "utf8",
    windowsHide: true
  });
}

test("help is asked for before or after the verb, and never after --", () => {
  assert.equal(askedUsage(["-h"]), usageOf());
  assert.equal(askedUsage(["--help"]), usageOf());
  assert.equal(askedUsage(["help"]), usageOf());
  assert.equal(askedUsage(["help", "dev"]), usageOf(Verb.DEV));
  assert.equal(askedUsage(["dev", "--attach", "-h"]), usageOf(Verb.DEV));
  assert.equal(askedUsage(["dev", "--", "-h"]), undefined);
  assert.equal(askedUsage(["dev", "--port", "1"]), undefined);
});

test("the usage names every verb, and a verb's own usage its flags", () => {
  for (const verb of Object.values(Verb)) {
    assert.match(usageOf(), new RegExp(`^ {2}${verb} `, "mu"));
    assert.match(usageOf(verb), new RegExp(`^usage: winui ${verb}`, "u"));
  }

  assert.match(usageOf(Verb.DEV), /--attach/u);
  assert.match(usageOf(Verb.INIT), /--template <name>/u);
});

test("the words after the first -- are the app's, a second -- included", () => {
  assert.deepEqual(splitAppArguments(["--fast", "--", "-h", "--", "--attach"]), {
    own: ["--fast"],
    forwarded: ["-h", "--", "--attach"]
  });
  assert.deepEqual(splitAppArguments(["--fast"]), {
    own: ["--fast"],
    forwarded: []
  });
});

test("winui dev -h prints the usage on stdout and starts nothing", () => {
  const { status, stdout, stderr } = winui(["dev", "-h"]);
  assert.equal(status, 0);
  assert.equal(stdout, `${usageOf(Verb.DEV)}\n`);
  assert.equal(stderr, "");
});

test("a verb winui does not know is an error on stderr", () => {
  const { status, stdout, stderr } = winui(["fly"]);
  assert.equal(status, 1);
  assert.equal(stdout, "");
  assert.match(stderr, /^usage: winui </u);
});
