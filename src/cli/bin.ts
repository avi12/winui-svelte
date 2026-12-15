#!/usr/bin/env node
import { run, Verb } from "./run.ts";

const [verb, ...args] = process.argv.slice(2);
function isVerb(word: string | undefined) {
  return Object.values<string>(Verb).includes(word ?? "");
}

if (!isVerb(verb)) {
  process.stderr.write(`usage: winui <${Object.values(Verb).join("|")}>\n`);
  process.exit(1);
}

const message = await run({
  verb: Object.values(Verb).find(candidate => candidate === verb) ?? Verb.CHECK,
  root: process.cwd(),
  args
});
process.stdout.write(`${message}\n`);
