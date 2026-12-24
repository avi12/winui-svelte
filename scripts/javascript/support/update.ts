import { missingBuiltIns } from "./built-ins.ts";
import { ENGINES_FILE, recordedEngines, runningEngine } from "./engines.ts";
import { PAGE_FILE, withTables } from "./page.ts";
import { readFileSync, writeFileSync } from "node:fs";

// `node scripts/javascript/support/update.ts`, and the same with `bun` and each supported Node.js: writes down what the
// running engine lacks, and the tables of docs/guide/javascript.md from every engine's answer.

const running = runningEngine();
const answers = [
  ...recordedEngines().filter(({ name }) => name !== running.name), {
    ...running,
    missing: missingBuiltIns()
  }
];
// Node.js first, the oldest of each first
const engines = answers.toSorted((first, second) => Number(first.name.startsWith("Bun")) - Number(second.name.startsWith("Bun")) || first.name.localeCompare(second.name, "en"));
writeFileSync(ENGINES_FILE, `${JSON.stringify(engines, null, 2)}\n`);
writeFileSync(
  PAGE_FILE, withTables({
  page: readFileSync(PAGE_FILE, "utf8"),
  engines
})
);
process.stdout.write(`${running.name} (${running.version}) recorded\n`);
