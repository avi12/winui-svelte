import { localLine } from "./local-line.ts";
import { switchableLine } from "#src/vite/dev/workers/followed-runner.js";
import { versioned } from "./manifest.ts";
import assert from "node:assert/strict";
import { test } from "node:test";

const MODULE_ID = "C:/app/threads/counter.ts";
const manifest = versioned({
  entry: MODULE_ID,
  builtins: [{
    type: "string",
    value: "node:fs"
  }],
  requests: {
    [MODULE_ID]: MODULE_ID,
    "fixture-tag\0C:/app/threads/counter.ts": {
      externalize: "file:///C:/app/node_modules/fixture-tag/index.cjs",
      type: "commonjs"
    }
  },
  modules: {
    [MODULE_ID]: {
      code: "export const count = 1;",
      id: MODULE_ID,
      url: "/threads/counter.ts",
      // As the server that made the build told its own runner, which had not evaluated it
      invalidate: true
    }
  },
  externals: {}
});

function ask({ name, data }: { readonly name: string; readonly data: unknown[] }) {
  const line = localLine(manifest);
  return new Promise(resolve => {
    line.listen(resolve);
    line.send({
      type: "custom",
      event: "vite:invoke",
      data: {
        id: "send:7",
        name,
        data
      }
    });
  });
}

test("the local line answers a fetch as the dev server did, by the request the runner makes", async () => {
  assert.deepEqual(
    await ask({
    name: "fetchModule",
    data: [MODULE_ID, undefined, { cached: false }]
  }), {
    type: "custom",
    event: "vite:invoke",
    data: {
      id: "response:7",
      data: {
        result: {
          ...manifest.modules[MODULE_ID],
          invalidate: false
        }
      }
    }
  }
  );
  const external = await ask({
    name: "fetchModule",
    data: ["fixture-tag", MODULE_ID, { cached: true }]
  });
  assert.deepEqual(external, {
    type: "custom",
    event: "vite:invoke",
    data: {
      id: "response:7",
      data: {
         result: manifest.requests["fixture-tag\0C:/app/threads/counter.ts"] 
      }
    }
  });
});

test("a module the runner already has is kept, as the server keeps it", async () => {
  const reply = await ask({
    name: "fetchModule",
    data: ["/threads/../threads/counter.ts", undefined, { cached: true }]
  });
  assert.match(JSON.stringify(reply), /not in this thread's runner-format build/u);
  assert.deepEqual(
    await ask({
    name: "fetchModule",
    data: [MODULE_ID, undefined, { cached: true }]
  }), {
    type: "custom",
    event: "vite:invoke",
    data: {
      id: "response:7",
      data: {
         result: {
         cache: true 
      } 
      }
    }
  }
  );
});

test("a switched line sends to the new end and delivers from both", () => {
  const sent: string[] = [];
  const handlers: ((message: unknown) => void)[] = [];
  function end(name: string) {
    return {
      send: (payload: unknown) => sent.push(`${name}:${String(payload)}`),
      listen: (handler: (message: unknown) => void) => handlers.push(handler)
    };
  }

  const { line, switchTo } = switchableLine(end("local"));
  const received: unknown[] = [];
  line.listen(message => received.push(message));
  line.send("first");
  switchTo(end("pipe"));
  line.send("second");
  for (const handler of handlers) {
    handler("reply");
  }

  assert.deepEqual(sent, ["local:first", "pipe:second"]);
  assert.deepEqual(received, ["reply", "reply"]);
});
