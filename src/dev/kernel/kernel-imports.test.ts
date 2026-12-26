import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";

// The kernel is what stays while the app runs: it loads nothing that a server generation replaces, so what it holds cannot grow unseen
const ENTRY = path.join(import.meta.dirname, "host-kernel.ts");
const KERNEL_FILES = ["host-kernel.ts", "protocol.ts", "server-host.ts", "switchboard.ts"];
const STATIC_IMPORT = /^import\s+(?!type\b)[^"'\n]*?from\s+["']([^"']+)["']/gmu;

function staticImports(file: string) {
  return [...readFileSync(file, "utf8").matchAll(STATIC_IMPORT)].map(match => match[1] ?? "");
}

test("the kernel's static imports reach only its own files and Node", () => {
  const seen = new Set<string>();
  const outside: string[] = [];
  const queue = [ENTRY];
  for (const file of queue) {
    if (seen.has(file)) {
      continue;
    }

    seen.add(file);
    for (const specifier of staticImports(file)) {
      if (specifier.startsWith("./")) {
        queue.push(path.resolve(path.dirname(file), specifier));
      } else if (!specifier.startsWith("node:")) {
        outside.push(`${path.basename(file)} imports ${specifier}`);
      }
    }
  }

  assert.deepEqual(outside, []);
  assert.deepEqual([...seen].map(file => path.basename(file)).toSorted(), KERNEL_FILES);
});
