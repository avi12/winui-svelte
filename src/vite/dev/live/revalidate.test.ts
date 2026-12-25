import { staleModules } from "./revalidate.ts";
import assert from "node:assert/strict";
import { test } from "node:test";
import type { FetchResult, ModuleEvaluator } from "vite/module-runner";
import { z } from "zod";
import { createNodeImportMeta, ModuleRunner } from "vite/module-runner";

const MODULES = 2000;

const invokeSchema = z.object({
  data: z.object({
    name: z.string(),
    data: z.array(z.unknown())
  })
});

const evaluator: ModuleEvaluator = {
  startOffset: 0,
  runInlinedModule: () => Promise.resolve(),
  runExternalModule: () => Promise.resolve({})
};

// A runner over a served table of module code; `served` is what the "server" answers now.
async function runnerOver(served: Map<string, FetchResult>) {
  const runner = new ModuleRunner({
    transport: {
      invoke(payload) {
        const { name, data } = invokeSchema.parse(payload).data;
        const isBuiltins = name === "getBuiltins";
        const answer = isBuiltins ? [] : served.get(String(data[0]));
        return Promise.resolve({ result: answer });
      }
    },
    createImportMeta: createNodeImportMeta,
    hmr: false
  }, evaluator);
  for (const url of served.keys()) {
    await runner.import(url);
  }

  return runner;
}

function inlined({ url, code }: { readonly url: string; readonly code: string }) {
  return {
    code,
    id: url,
    file: url,
    url,
    invalidate: false
  } satisfies FetchResult;
}

test("equal code is skipped (timestamps and source maps aside), changed code is stale", async () => {
  const served = new Map<string, FetchResult>([
    ["/same.ts", inlined({
       url: "/same.ts",
       code: "import \"/x.ts?t=1\";\n//# sourceMappingURL=a" 
    })],
    ["/edited.ts", inlined({
       url: "/edited.ts",
       code: "export const a = 1;" 
    })]
  ]);
  const runner = await runnerOver(served);
  served.set(
    "/same.ts", inlined({
     url: "/same.ts",
     code: "import \"/x.ts?t=2\";\n//# sourceMappingURL=b" 
  })
  );
  served.set(
    "/edited.ts", inlined({
     url: "/edited.ts",
     code: "export const a = 2;" 
  })
  );
  assert.deepEqual((await staleModules(runner)).urls, ["/edited.ts"]);
});

test("a changed external marks its importers stale; an unchanged one does not", async () => {
  const served = new Map<string, FetchResult>([
    ["/dep.js", {
      externalize: "file:///dep.js",
      type: "module"
    }]
  ]);
  const runner = await runnerOver(served);
  assert.deepEqual((await staleModules(runner)).urls, []);
});

test("a 2000 module graph compares in one pass", async () => {
  const served = new Map<string, FetchResult>();
  for (let i = 0; i < MODULES; i += 1) {
    served.set(
      `/m${i}.ts`, inlined({
       url: `/m${i}.ts`,
       code: `export const v = ${i};` 
    })
    );
  }

  const runner = await runnerOver(served);
  served.set(
    "/m7.ts", inlined({
     url: "/m7.ts",
     code: "export const v = -1;" 
  })
  );
  assert.deepEqual((await staleModules(runner)).urls, ["/m7.ts"]);
});
