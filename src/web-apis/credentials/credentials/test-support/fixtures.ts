import assert from "node:assert/strict";
import { generateKeyPairSync, type KeyObject, sign } from "node:crypto";

const { installCredentials } = await import("#src/web-apis/credentials/credentials.js");
const { UserVerificationResult } = await import("#src/web-apis/credentials/credentials-authenticator.js");

type Backend = NonNullable<Parameters<typeof installCredentials>[0]>["backend"];

export const ORIGIN = "https://login.example.com";

export const RS256 = -257;

/**
 *
 */
export function fakeBackend({ isAvailable = true, verification = "verified" }: {
  isAvailable?: boolean;
  verification?: typeof UserVerificationResult[keyof typeof UserVerificationResult];
} = {}) {
  const entries = new Map<string, Map<string, string>>();
  const keys = new Map<string, {
    publicKey: KeyObject;
    privateKey: KeyObject;
  }>();
  const calls: string[] = [];
  const backend = {
    vault: {
      add({ resource, userName, password }) {
        const users = entries.get(resource) ?? new Map<string, string>();
        users.set(userName, password);
        entries.set(resource, users);
      },
      list(resource) {
        return [...entries.get(resource) ?? []].map(([userName, password]) => ({
          userName,
          password
        }));
      },
      remove({ resource, userName }) {
        entries.get(resource)?.delete(userName);
      }
    },
    keys: {
      isAvailable: () => Promise.resolve(isAvailable),
      createKey({ name }) {
        calls.push(`create ${name}`);
        const pair = generateKeyPairSync("rsa", { modulusLength: 2048 });
        keys.set(name, pair);
        return Promise.resolve(
          new Uint8Array(pair.publicKey.export({
            type: "spki",
            format: "der"
          }))
        );
      },
      sign({ name, data }) {
        calls.push(`sign ${name}`);
        const pair = keys.get(name);
        if (!pair) {
          return Promise.reject(new DOMException("no key", "NotAllowedError"));
        }

        return Promise.resolve(new Uint8Array(sign("sha256", data, pair.privateKey)));
      },
      deleteKey(name) {
        calls.push(`delete ${name}`);
        keys.delete(name);
        return Promise.resolve();
      },
      verifyUser(message) {
        calls.push(`verify ${message}`);
        return Promise.resolve(verification);
      }
    }
  } satisfies NonNullable<Backend>;
  return {
    backend,
    entries,
    calls
  };
}

/**
 *
 */
export function withCredentials({ fake = fakeBackend(), options = {} }: {
  fake?: ReturnType<typeof fakeBackend>;
  options?: Omit<NonNullable<Parameters<typeof installCredentials>[0]>, "backend" | "origin">;
}) {
  return async (run: (container: typeof navigator.credentials) => Promise<void>) => {
    const uninstall = installCredentials({
      ...options,
      backend: fake.backend,
      origin: ORIGIN
    });
    try {
      await run(navigator.credentials);
    } finally {
      uninstall();
    }
  };
}

/**
 *
 */
export async function domRejection(promise: Promise<unknown>) {
  const error = await rejection(promise);
  assert.ok(error instanceof DOMException);
  return error;
}

/**
 *
 */
export async function rejection(promise: Promise<unknown>) {
  try {
    await promise;
  } catch (error) {
    return error;
  }

  return undefined;
}

/**
 *
 */
export function creationOptions(overrides: Partial<PublicKeyCredentialCreationOptions> = {}) {
  return {
    rp: {
      name: "Example"
    },
    user: {
      id: Uint8Array.of(1, 2, 3),
      name: "avi",
      displayName: "Avi"
    },
    challenge: Uint8Array.of(9, 8, 7),
    pubKeyCredParams: [{
      type: "public-key",
      alg: RS256
    }],
    ...overrides
  } satisfies PublicKeyCredentialCreationOptions;
}
