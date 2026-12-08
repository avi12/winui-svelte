import {
  creationOptions,
  domRejection,
  fakeBackend,
  withCredentials
} from "#src/web-apis/credentials/credentials/test-support/fixtures.js";
import assert from "node:assert/strict";
import { test } from "node:test";

const { PublicKeyCredential, installCredentials } = await import("#src/web-apis/credentials/credentials.js");

async function nameOf(promise: Promise<unknown>) {
  return (await domRejection(promise)).name;
}

test("get without allowCredentials finds the discoverable credential, or asks", async () => {
  const fake = fakeBackend();
  await withCredentials({ fake })(async container => {
    const first = await container.create({ publicKey: creationOptions() });
    assert.ok(first instanceof PublicKeyCredential);
    const found = await container.get({
      publicKey: {
        challenge: Uint8Array.of(1)
      }
    });
    assert.ok(found instanceof PublicKeyCredential);
    assert.equal(found.id, first.id);
  });
  const two = fakeBackend();
  const offered: string[] = [];
  await withCredentials({
    fake: two,
    options: {
      chooseAccount(accounts) {
        offered.push(...accounts.map(account => account.name));
        return Promise.resolve(accounts[1]?.id);
      }
    }
  })(async container => {
    await container.create({ publicKey: creationOptions() });
    const second = await container.create({
      publicKey: creationOptions({
        user: {
          id: Uint8Array.of(4),
          name: "other",
          displayName: "Other"
        }
      })
    });
    assert.ok(second instanceof PublicKeyCredential);
    const found = await container.get({
      publicKey: {
        challenge: Uint8Array.of(1)
      }
    });
    assert.ok(found instanceof PublicKeyCredential);
    assert.equal(found.id, second.id);
    assert.deepEqual(offered.sort(), ["avi", "other"]);
  });
});

test("registration and sign-in reject with the spec's errors", async () => {
  const fake = fakeBackend();
  await withCredentials({ fake })(async container => {
    assert.equal(
      await nameOf(
        container.create({
          publicKey: creationOptions({
            pubKeyCredParams: [{
              type: "public-key",
              alg: -7
            }]
          })
        })
      ), "NotSupportedError"
    );
    assert.equal(
      await nameOf(
        container.create({
          publicKey: creationOptions({
            authenticatorSelection: {
              authenticatorAttachment: "cross-platform"
            }
          })
        })
      ), "NotSupportedError"
    );
    assert.equal(
      await nameOf(
        container.create({
          publicKey: creationOptions({
            rp: {
              id: "other.org",
              name: "Other"
            }
          })
        })
      ), "SecurityError"
    );
    assert.equal(
      await nameOf(
        container.get({
          publicKey: {
            challenge: Uint8Array.of(1),
            rpId: "other.org"
          }
        })
      ), "SecurityError"
    );
    assert.equal(
      await nameOf(
        container.get({
          publicKey: {
            challenge: Uint8Array.of(1)
          }
        })
      ), "NotAllowedError"
    );

    const created = await container.create({
      publicKey: creationOptions({
        rp: {
          id: "example.com",
          name: "Example"
        }
      })
    });
    assert.ok(created instanceof PublicKeyCredential);
    assert.equal(
      await nameOf(
        container.create({
          publicKey: creationOptions({
            rp: {
              id: "example.com",
              name: "Example"
            },
            excludeCredentials: [{
              type: "public-key",
              id: created.rawId
            }]
          })
        })
      ), "InvalidStateError"
    );
    assert.equal(
      await nameOf(
        container.get({
          publicKey: {
            challenge: Uint8Array.of(1),
            allowCredentials: [{
              type: "public-key",
              id: Uint8Array.of(0)
            }]
          }
        })
      ), "NotAllowedError"
    );

    const controller = new AbortController();
    controller.abort();
    assert.equal(
      await nameOf(
        container.create({
          publicKey: creationOptions(),
          signal: controller.signal
        })
      ), "AbortError"
    );
  });
});

test("an unset-up Windows Hello and an insecure origin are refused", async () => {
  await withCredentials({ fake: fakeBackend({ isAvailable: false }) })(async container => {
    assert.equal(await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable(), false);
    assert.equal(await PublicKeyCredential.isConditionalMediationAvailable(), false);
    assert.equal((await domRejection(container.create({ publicKey: creationOptions() }))).name, "NotAllowedError");
  });
  const uninstall = installCredentials({
    backend: fakeBackend().backend,
    origin: "http://example.com"
  });
  try {
    const error = await domRejection(navigator.credentials.create({ publicKey: creationOptions() }));
    assert.equal(error.name, "SecurityError");
  } finally {
    uninstall();
  }
});

test("a user who cancels Windows Hello makes the promise reject with NotAllowedError", async () => {
  const fake = fakeBackend();
  fake.backend.keys.createKey = () => Promise.reject(new DOMException("canceled", "NotAllowedError"));
  await withCredentials({ fake })(async container => {
    assert.equal((await domRejection(container.create({ publicKey: creationOptions() }))).name, "NotAllowedError");
    assert.equal(fake.entries.size, 0);
  });
});

test("extras: a verification message gates the request; verifyUser and deleteCredential", async () => {
  const refusing = fakeBackend({ verification: "canceled" });
  await withCredentials({ fake: refusing })(async container => {
    const error = await domRejection(
      container.create({
        publicKey: creationOptions(),
        userVerificationMessage: "Create your passkey"
      })
    );
    assert.equal(error.name, "NotAllowedError");
    assert.deepEqual(refusing.calls, ["verify Create your passkey"]);
    assert.equal(await PublicKeyCredential.verifyUser("Check"), "canceled");
  });

  const fake = fakeBackend();
  await withCredentials({ fake })(async container => {
    const created = await container.create({
      publicKey: creationOptions(),
      userVerificationMessage: "Create your passkey"
    });
    assert.ok(created instanceof PublicKeyCredential);
    assert.equal(fake.calls[0], "verify Create your passkey");
    assert.equal(await PublicKeyCredential.deleteCredential({ id: created.id }), true);
    assert.equal(await PublicKeyCredential.deleteCredential({ id: created.id }), false);
    assert.equal(fake.calls.some(call => call.startsWith("delete ")), true);
    assert.equal(
      (await domRejection(
        container.get({
          publicKey: {
            challenge: Uint8Array.of(1)
          }
        })
      )).name, "NotAllowedError"
    );
  });
});
