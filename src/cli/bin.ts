#!/usr/bin/env node
import { askedUsage, usageOf, verbOf } from "./usage.ts";

const words = process.argv.slice(2);
const usage = askedUsage(words);
const [word, ...args] = words;
const verb = verbOf(word);
if (usage !== undefined) {
  process.stdout.write(`${usage}\n`);
} else if (verb === undefined) {
  process.stderr.write(`${usageOf()}\n`);
  process.exitCode = 1;
} else {
  // Loaded only now: it brings Vite, which help does not need
  const { run } = await import("./run.ts");
  const message = await run({
    verb,
    root: process.cwd(),
    args
  });
  process.stdout.write(`${message}\n`);
}
