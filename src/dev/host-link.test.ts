import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { test } from "node:test";

const CHILD = path.join(import.meta.dirname, "test-support", "link-child.ts");
const EXIT_LIMIT_MILLISECONDS = 5000;
const STAYS_ALIVE_MILLISECONDS = 600;

// The host keeps its end of the pipes open, as the host of a window process does, so only the child
// letting go of stdin can end it
async function startChild(isStopping: boolean) {
  const code = `const { main } = await import(${JSON.stringify(pathToFileURL(CHILD).href)}); main({ isStopping: ${isStopping} });`;
  const child = spawn(process.execPath, ["--disable-warning=ExperimentalWarning", "--input-type=module", "-e", code], {
    stdio: ["pipe", "ignore", "inherit", "ipc"]
  });
  await once(child, "message");
  child.send("window closed");
  return child;
}

test("a window process whose window has closed lets go of the host's pipes and exits", async () => {
  const child = await startChild(true);
  const timer = setTimeout(() => child.kill(), EXIT_LIMIT_MILLISECONDS);
  const [code, signal] = await once(child, "exit");
  clearTimeout(timer);
  assert.equal(signal, null, "it ended by itself");
  assert.equal(code, 0);
});

test("a link that is not stopped keeps the process alive, which is what the stop is for", async () => {
  const child = await startChild(false);
  let hasExited = false;
  child.once("exit", () => {
    hasExited = true;
  });
  await new Promise(resolve => setTimeout(resolve, STAYS_ALIVE_MILLISECONDS));
  assert.equal(hasExited, false);
  child.kill();
  await once(child, "exit");
});
