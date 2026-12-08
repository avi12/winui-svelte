import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

const { Runtime } = await import("#src/chrome/runtime/runtime.js");
const { MemoryEnd } = await import("#src/state/transports/memory.js");
const { NATIVE_HOST_REGISTRY_KEY } = await import("#src/chrome/runtime/messaging/native-host.js");

const ECHO_HOST = "echo-host.exe";

// A native messaging host: echoes each message with the origin it was given
// (its first argument), and exits on "quit".
const ECHO_HOST_SOURCE = `
const HEADER_BYTES = 4;
let pending = Buffer.alloc(0);
process.stdin.on("data", chunk => {
  pending = Buffer.concat([pending, chunk]);
  while (pending.length >= HEADER_BYTES) {
    const length = pending.readUInt32LE(0);
    if (pending.length < HEADER_BYTES + length) {
      return;
    }
    const message = JSON.parse(pending.subarray(HEADER_BYTES, HEADER_BYTES + length).toString("utf8"));
    pending = pending.subarray(HEADER_BYTES + length);
    if (message === "quit") {
      process.exit(0);
    }
    const body = Buffer.from(JSON.stringify({ echo: message, origin: process.argv[1] }), "utf8");
    const header = Buffer.alloc(HEADER_BYTES);
    header.writeUInt32LE(body.length);
    process.stdout.write(Buffer.concat([header, body]));
  }
});
`;

const IDENTITY = {
  packageInfo: () => null,
  packageJson: () => ({
    file: path.join("C:", "app", "package.json"),
    text: JSON.stringify({
      name: "demo-app",
      version: "1.2.3",
      description: "A demo"
    })
  })
};

/**
 *
 */
export function runtimeOf(options: ConstructorParameters<typeof Runtime>[0] = {}) {
  return new Runtime({
    ...IDENTITY,
    suspendSource: null,
    ...options
  });
}

/**
 *
 */
export function linked() {
  const [left, right] = MemoryEnd.pair();
  const first = runtimeOf();
  const second = runtimeOf();
  first.addLink(left);
  second.addLink(right);
  return {
    first,
    second
  };
}

/**
 *
 */
export function noop() {}

/**
 *
 */
export async function withRegisteredHost({ run, origins }: {
  run: (runtime: InstanceType<typeof Runtime>) => Promise<void>;
  origins?: readonly string[];
}) {
  const folder = await mkdtemp(path.join(tmpdir(), "native-host-"));
  try {
    const manifest = path.join(folder, "host.json");
    await writeFile(
      manifest, JSON.stringify({
        name: "com.example.echo",
        path: "echo-host.exe",
        type: "stdio",
        ...origins === undefined ? {} : { allowed_origins: origins }
      })
    );
    const registry = {
      hasKey: () => false,
      setString() {},
      deleteTree() {},
      deleteValue() {},
      deleteKeyIfEmpty: () => false,
      readString: ({ key }: { key: string }) => key === `${NATIVE_HOST_REGISTRY_KEY}\\com.example.echo` ? manifest : undefined
    };
    const runtime = runtimeOf({
      registry,
      spawnHost() {
        throw new Error("replaced below");
      }
    });
    await run(runtime);
  } finally {
    await rm(folder, {
      recursive: true,
      force: true
    });
  }
}

/**
 *
 */
export function echoRuntime() {
  return runtimeOf({
    async resolveHost(name) {
      assert.equal(name, "com.example.echo");
      return ECHO_HOST;
    },
    spawnHost: ({ arguments: hostArguments }) => spawn(process.execPath, ["-e", ECHO_HOST_SOURCE, ...hostArguments], { stdio: ["pipe", "pipe", "ignore"] })
  });
}
