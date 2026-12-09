import { EXIT_SCENARIOS, LARGE_OUTPUT_BYTES } from "#src/dotnet/test-support/exit-scenarios.js";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { createRequire } from "node:module";
import { join } from "node:path";
import { test } from "node:test";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath } from "node:url";

const CHILD = fileURLToPath(new URL("../test-support/exit-child.ts", import.meta.url));
const CHILD_TIMEOUT_MILLISECONDS = 30_000;
const SLOW_READER_MILLISECONDS = 500;

// node-api-dotnet is optional: from the folder this variable names, or the repository's own install.
const packagesFolder = process.env["WINUI_SVELTE_DOTNET_PACKAGES"];
const requireFrom = packagesFolder ? join(packagesFolder, "package.json") : fileURLToPath(import.meta.url);

function findDotnetBridge() {
  try {
    return createRequire(requireFrom).resolve("node-api-dotnet/net10.0");
  } catch {
    return undefined;
  }
}

async function run({ scenario, readerDelay = 0 }: {
  readonly scenario: string;
  readonly readerDelay?: number;
}) {
  const child = spawn(process.execPath, [CHILD, scenario, requireFrom], {
    timeout: CHILD_TIMEOUT_MILLISECONDS,
    windowsHide: true
  });
  const closed = once(child, "close");
  let errors = "";
  child.stderr.setEncoding("utf8").on("data", (text: string) => errors += text);
  await delay(readerDelay);
  let output = "";
  child.stdout.setEncoding("utf8").on("data", (text: string) => output += text);
  const [code] = await closed;
  return {
    code,
    output,
    errors
  };
}

for (const [scenario, expected] of [
  [EXIT_SCENARIOS.SUCCESS, 0],
  [EXIT_SCENARIOS.FAILURE, 1],
  [EXIT_SCENARIOS.EXIT_CODE, 3]
] as const) {
  test(`an armed process keeps its exit code: ${scenario}`, async () => {
    const { code, errors } = await run({ scenario });
    assert.equal(code, expected, errors);
  });
}

test("an uncaught error is printed once and exits 1", async () => {
  const { code, errors } = await run({ scenario: EXIT_SCENARIOS.THROW });
  assert.equal(code, 1, errors);
  assert.equal(errors.match(/Error: uncaught on purpose/g)?.length, 1, errors);
});

test("exit listeners added after arming run before the process ends", async () => {
  const { code, output, errors } = await run({ scenario: EXIT_SCENARIOS.LATER_LISTENER });
  assert.equal(output, "earlier\nlater 0\nonce\n", errors);
  assert.equal(code, 3);
});

test("a throwing exit listener is printed and exits 1", async () => {
  const { code, errors } = await run({ scenario: EXIT_SCENARIOS.THROWING_LISTENER });
  assert.equal(code, 1, errors);
  assert.match(errors, /listener failed on purpose/);
});

test("piped output survives for a slow reader", async () => {
  const { code, output } = await run({
    scenario: EXIT_SCENARIOS.LARGE_OUTPUT,
    readerDelay: SLOW_READER_MILLISECONDS
  });
  assert.equal(code, 0);
  assert.equal(output.length, LARGE_OUTPUT_BYTES);
});

test("loading is refused until the main thread arms", async () => {
  const { code, errors } = await run({ scenario: EXIT_SCENARIOS.UNARMED });
  assert.equal(code, 1);
  assert.match(errors, /armDotnetExit\(\)/);
});

for (const scenario of [EXIT_SCENARIOS.CLR, EXIT_SCENARIOS.CLR_ON_WORKER]) {
  test(`the process ends cleanly with the CLR loaded: ${scenario}`, { skip: !findDotnetBridge() }, async () => {
    const { code, output, errors } = await run({ scenario });
    assert.match(output, /^clr \d+\./, errors);
    assert.equal(code, 0, errors);
  });
}
