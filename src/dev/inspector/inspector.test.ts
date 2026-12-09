import { inspectApp, listInspectors } from "./client.ts";
import type { InspectorAddress } from "./server/discovery.ts";
import { createInspection } from "./server/registry.ts";
import { InspectKind, requestSchema } from "./schema.ts";
import { startInspectorServer } from "./server/server.ts";
import { createTreeRenderer } from "#src/renderer/tree/tree.js";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { request as httpRequest } from "node:http";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { MessageChannel } from "node:worker_threads";

function fakeApp() {
  const renderer = createTreeRenderer({
    create: () => null,
    setAttribute() {},
    removeAttribute() {},
    removed() {},
    fragmentChanged() {},
    childrenChanged() {},
    listen: () => null
  });
  const inspection = createInspection({
    renderer,
    describe: element => ({
      name: `${element.name} peer`,
      controlType: "Button",
      width: 80,
      height: 32
    })
  });
  const fragment = renderer.createFragment();
  const panel = renderer.createElement("stack-panel");
  const button = renderer.createElement("button");
  Object.defineProperty(button, "__svelte_meta", {
    value: {
      loc: {
        file: "App.svelte",
        line: 3,
        column: 2
      }
    }
  });
  button.setAttribute("name", "save");
  button.setAttribute("command", () => {});
  fragment.append(panel);
  panel.append(button);
  return {
    inspection,
    button
  };
}

test("the tree and an element tell the current props, source and size", () => {
  const { inspection, button } = fakeApp();
  const tree = inspection.answer({
    kind: InspectKind.TREE
  });
  assert.ok(tree.kind === InspectKind.TREE);
  const [entry] = tree.roots[0]?.children ?? [];
  assert.equal(tree.roots.length, 1);
  assert.equal(entry?.name, "save");
  assert.equal(entry.automationName, "button peer");
  assert.equal(entry.source?.file, "App.svelte");

  button.setAttribute("isEnabled", false);
  const details = inspection.answer({
    kind: InspectKind.ELEMENT,
    id: entry.id
  });
  assert.ok(details.kind === InspectKind.ELEMENT);
  assert.deepEqual(details.element.props, {
    name: "save",
    command: "[function]",
    isEnabled: false
  });
  assert.deepEqual(details.element.size, {
    width: 80,
    height: 32
  });

  button.remove();
  const gone = inspection.answer({
    kind: InspectKind.ELEMENT,
    id: entry.id
  });
  assert.equal(gone.kind, InspectKind.ERROR);
});

test("a prop can be set on an element that is in the tree", () => {
  const { inspection, button } = fakeApp();
  const id = inspection.answer({
    kind: InspectKind.TREE
  });
  assert.ok(id.kind === InspectKind.TREE);
  const entry = id.roots[0]?.children[0];
  assert.ok(entry);
  const changed = inspection.answer({
    kind: InspectKind.SET,
    id: entry.id,
    name: "isEnabled",
    value: false
  });
  assert.ok(changed.kind === InspectKind.ELEMENT);
  assert.equal(changed.element.props["isEnabled"], false);
  assert.equal(button.attributes.get("isEnabled"), false);

  button.remove();
  const gone = inspection.answer({
    kind: InspectKind.SET,
    id: entry.id,
    name: "isEnabled",
    value: true
  });
  assert.equal(gone.kind, InspectKind.ERROR);
});

function statusOf({ address, headers, body }: {
  address: InspectorAddress;
  headers: Record<string, string>;
  body: string;
}) {
  return new Promise<number | undefined>((resolve, reject) => {
    const outgoing = httpRequest({
      host: "127.0.0.1",
      port: address.port,
      path: "/inspect",
      method: "POST",
      headers
    }, incoming => {
      incoming.resume();
      resolve(incoming.statusCode);
    });
    outgoing.on("error", reject);
    outgoing.end(body);
  });
}

test("the server answers only a local caller that holds this run's token", async () => {
  const folder = mkdtempSync(path.join(tmpdir(), "inspector-"));
  const channel = new MessageChannel();
  const { inspection } = fakeApp();
  channel.port2.on("message", ({ ticket, request }) => channel.port2.postMessage({
    ticket,
    response: inspection.answer(requestSchema.parse(request))
  }));
  const server = await startInspectorServer({
    port: channel.port1,
    root: folder,
    folder
  });
  try {
    const [address] = listInspectors({ folder });
    assert.ok(address);
    const answer = await inspectApp({
      address,
      request: {
        kind: InspectKind.TREE
      }
    });
    assert.equal(answer.kind, InspectKind.TREE);

    const authorization = `Bearer ${address.token}`;
    const body = JSON.stringify({
      kind: InspectKind.TREE
    });
    const statuses = await Promise.all([
      statusOf({
        address,
        headers: {},
        body
      }),
      statusOf({
        address,
        headers: {
          authorization,
          origin: "http://example.com"
        },
        body
      }),
      statusOf({
        address,
        headers: {
          authorization,
          host: `example.com:${address.port}`
        },
        body
      }),
      statusOf({
        address,
        headers: {
          authorization
        },
        body: "{\"kind\":\"click\"}"
      })
    ]);
    assert.deepEqual(statuses, [403, 403, 403, 400]);
  } finally {
    server.close();
    assert.deepEqual(listInspectors({ folder }), []);
    rmSync(folder, {
      recursive: true,
      force: true
    });
  }
});
