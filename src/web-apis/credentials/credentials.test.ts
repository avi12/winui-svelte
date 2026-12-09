import {
  creationOptions,
  domRejection,
  fakeBackend,
  ORIGIN,
  rejection,
  RS256,
  withCredentials
} from "#src/web-apis/credentials/credentials/test-support/fixtures.js";
import assert from "node:assert/strict";
import { createHash, createPublicKey, verify } from "node:crypto";
import { test } from "node:test";

const {
  AuthenticatorAssertionResponse,
  AuthenticatorAttestationResponse,
  PasswordCredential,
  PublicKeyCredential,
  installCredentials
} = await import("./credentials.ts");

function publicKeyOf(credential: unknown) {
  assert.ok(credential instanceof PublicKeyCredential);
  return credential;
}

function mapOf(value: unknown) {
  assert.ok(value instanceof Map);
  return value;
}

function bytesValueOf(value: unknown) {
  assert.ok(value instanceof Uint8Array);
  return value;
}

function attestationOf(credential: { readonly response: object }) {
  const { response } = credential;
  assert.ok(response instanceof AuthenticatorAttestationResponse);
  return response;
}

function assertionOf(credential: { readonly response: object }) {
  const { response } = credential;
  assert.ok(response instanceof AuthenticatorAssertionResponse);
  return response;
}

function bytesOf(buffer: ArrayBuffer) {
  return new Uint8Array(buffer);
}

interface Decoded {
  value: unknown;
  end: number;
}

function decodeCbor({ bytes, start = 0 }: {
  bytes: Uint8Array;
  start?: number;
}): Decoded {
  const initial = bytes[start] ?? 0;
  const major = initial >> 5;
  const info = initial & 0x1f;
  let offset = start + 1;
  let length = info;
  const isOneByte = info === 24;
  if (isOneByte) {
    length = bytes[offset] ?? 0;
    offset += 1;
  } else if (info === 25) {
    length = ((bytes[offset] ?? 0) << 8) | (bytes[offset + 1] ?? 0);
    offset += 2;
  }

  const isUnsigned = major === 0;
  if (isUnsigned) {
    return {
      value: length,
      end: offset
    };
  }

  const isNegative = major === 1;
  if (isNegative) {
    return {
      value: -1 - length,
      end: offset
    };
  }

  const isString = major === 2 || major === 3;
  if (isString) {
    const slice = bytes.slice(offset, offset + length);
    return {
      value: major === 2 ? slice : Buffer.from(slice).toString("utf8"),
      end: offset + length
    };
  }

  const map = new Map<unknown, unknown>();
  for (let i = 0; i < length; i += 1) {
    const key = decodeCbor({
      bytes,
      start: offset
    });
    const value = decodeCbor({
      bytes,
      start: key.end
    });
    map.set(key.value, value.value);
    offset = value.end;
  }

  return {
    value: map,
    end: offset
  };
}

test("installs the globals and navigator.credentials, and uninstall removes them", () => {
  const uninstall = installCredentials({ backend: fakeBackend().backend });
  assert.equal(typeof navigator.credentials.get, "function");
  assert.equal(typeof globalThis.PublicKeyCredential, "function");
  uninstall();
  assert.equal("credentials" in navigator, false);
  assert.equal("PasswordCredential" in globalThis, false);
});

test("a password credential is stored, read back, and silent access follows preventSilentAccess", async () => {
  const fake = fakeBackend();
  await withCredentials({ fake })(async container => {
    const credential = await container.create({
      password: {
        id: "avi",
        password: "s3cret",
        name: "Avi"
      }
    });
    assert.ok(credential instanceof PasswordCredential);
    assert.equal(credential.type, "password");
    assert.equal(fake.entries.size, 0);

    await container.store(credential);
    assert.equal(fake.entries.get(ORIGIN)?.get("avi"), "s3cret");

    const silent = await container.get({
      password: true,
      mediation: "silent"
    });
    assert.ok(silent instanceof PasswordCredential);
    assert.equal(silent.id, "avi");
    assert.equal(silent.password, "s3cret");

    await container.preventSilentAccess();
    assert.equal(
      await container.get({
        password: true,
        mediation: "silent"
      }), null
    );
    const asked = await container.get({ password: true });
    assert.ok(asked instanceof PasswordCredential);
    const silentAgain = await container.get({
      password: true,
      mediation: "silent"
    });
    assert.ok(silentAgain instanceof PasswordCredential);
  });
});

test("get resolves null with nothing stored, with several accounts silently, and with no options", async () => {
  const fake = fakeBackend();
  await withCredentials({ fake })(async container => {
    assert.equal(await container.get({ password: true }), null);
    assert.equal(await container.get(), null);
    await container.store(
      new PasswordCredential({
        id: "one",
        password: "1"
      })
    );
    await container.store(
      new PasswordCredential({
        id: "two",
        password: "2"
      })
    );
    assert.equal(
      await container.get({
        password: true,
        mediation: "silent"
      }), null
    );
  });
});

test("several accounts go to the chooser; cancelling resolves null", async () => {
  const fake = fakeBackend();
  const offered: string[][] = [];
  let answer: string | undefined = "two";
  await withCredentials({
    fake,
    options: {
      chooseAccount(accounts) {
        offered.push(accounts.map(account => account.id));
        return Promise.resolve(answer);
      }
    }
  })(async container => {
    await container.store(
      new PasswordCredential({
        id: "one",
        password: "1"
      })
    );
    await container.store(
      new PasswordCredential({
        id: "two",
        password: "2"
      })
    );
    const chosen = await container.get({ password: true });
    assert.ok(chosen instanceof PasswordCredential);
    assert.equal(chosen.id, "two");
    assert.deepEqual(offered, [["one", "two"]]);
    answer = undefined;
    assert.equal(await container.get({ password: true }), null);
  });
});

test("store rejects what it cannot keep and create rejects what it cannot make", async () => {
  await withCredentials({})(async container => {
    const publicKey = await container.create({ publicKey: creationOptions() });
    assert.equal((await domRejection(container.store(publicKeyOf(publicKey)))).name, "NotSupportedError");
    assert.ok(
      await rejection(
        container.store({
          id: "x",
          type: "password"
        })
      ) instanceof TypeError
    );
    assert.equal((await domRejection(container.create({}))).name, "NotSupportedError");
    assert.ok(
      await rejection(
        container.create({
          // @ts-expect-error -- a password credential without a password is what is being rejected
          password: {
            id: "x"
          }
        })
      ) instanceof TypeError
    );
    assert.equal(
      (await domRejection(
        container.get({
          password: true,
          mediation: "conditional"
        })
      )).name, "NotSupportedError"
    );
  });
});

test("the registration response has the bytes a relying party reads", async () => {
  const fake = fakeBackend();
  await withCredentials({ fake })(async container => {
    const credential = await container.create({ publicKey: creationOptions() });
    assert.ok(credential instanceof PublicKeyCredential);
    assert.equal(credential.type, "public-key");
    assert.equal(credential.authenticatorAttachment, "platform");
    assert.deepEqual(credential.getClientExtensionResults(), {});
    assert.equal(Buffer.from(credential.rawId).toString("base64url"), credential.id);

    const response = attestationOf(credential);
    const clientData = JSON.parse(Buffer.from(response.clientDataJSON).toString("utf8"));
    assert.deepEqual(clientData, {
      type: "webauthn.create",
      challenge: Buffer.from([9, 8, 7]).toString("base64url"),
      origin: ORIGIN,
      crossOrigin: false
    });
    assert.deepEqual(response.getTransports(), ["internal"]);
    assert.equal(response.getPublicKeyAlgorithm(), RS256);

    const attestation = mapOf(decodeCbor({ bytes: bytesOf(response.attestationObject) }).value);
    assert.equal(attestation.get("fmt"), "none");
    assert.equal(mapOf(attestation.get("attStmt")).size, 0);
    const authenticatorData = bytesValueOf(attestation.get("authData"));
    assert.deepEqual(authenticatorData, bytesOf(response.getAuthenticatorData()));
    assert.deepEqual(
      authenticatorData.slice(0, 32),
      new Uint8Array(createHash("sha256").update("login.example.com").digest())
    );
    assert.equal(authenticatorData[32], 0x45);
    assert.deepEqual(authenticatorData.slice(33, 37), Uint8Array.of(0, 0, 0, 0));
    assert.equal(authenticatorData.slice(37, 53).every(byte => byte === 0), true);
    const idLength = ((authenticatorData[53] ?? 0) << 8) | (authenticatorData[54] ?? 0);
    assert.deepEqual(authenticatorData.slice(55, 55 + idLength), bytesOf(credential.rawId));

    const cose = mapOf(
      decodeCbor({
        bytes: authenticatorData,
        start: 55 + idLength
      }).value
    );
    const jwk = createPublicKey({
      key: Buffer.from(response.getPublicKey()),
      format: "der",
      type: "spki"
    }).export({ format: "jwk" });
    assert.equal(cose.get(1), 3);
    assert.equal(cose.get(3), RS256);
    assert.equal(Buffer.from(bytesValueOf(cose.get(-1))).toString("base64url"), jwk.n);
    assert.equal(Buffer.from(bytesValueOf(cose.get(-2))).toString("base64url"), jwk.e);
  });
});

test("the assertion verifies against the registered key, and the counter climbs", async () => {
  const fake = fakeBackend();
  await withCredentials({ fake })(async container => {
    const created = await container.create({ publicKey: creationOptions() });
    assert.ok(created instanceof PublicKeyCredential);
    const spki = Buffer.from(attestationOf(created).getPublicKey());

    const counters: number[] = [];
    for (const challenge of [Uint8Array.of(1), Uint8Array.of(2)]) {
      const assertion = await container.get({
        publicKey: {
          challenge,
          allowCredentials: [{
            type: "public-key",
            id: created.rawId
          }]
        }
      });
      assert.ok(assertion instanceof PublicKeyCredential);
      const response = assertionOf(assertion);
      assert.equal(assertion.id, created.id);
      assert.deepEqual(bytesOf(response.userHandle ?? new ArrayBuffer(0)), Uint8Array.of(1, 2, 3));
      const clientData = JSON.parse(Buffer.from(response.clientDataJSON).toString("utf8"));
      assert.equal(clientData.type, "webauthn.get");
      assert.equal(clientData.challenge, Buffer.from(challenge).toString("base64url"));
      const signed = Buffer.concat([
        Buffer.from(response.authenticatorData),
        createHash("sha256").update(Buffer.from(response.clientDataJSON)).digest()
      ]);
      const isValid = verify(
        "sha256", signed, createPublicKey({
          key: spki,
          format: "der",
          type: "spki"
        }), Buffer.from(response.signature)
      );
      assert.equal(isValid, true);
      const data = Buffer.from(response.authenticatorData);
      assert.equal(data[32], 0x05);
      counters.push(data.readUInt32BE(33));
    }

    assert.deepEqual(counters, [1, 2]);
  });
});
