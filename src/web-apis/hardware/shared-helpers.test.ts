import assert from "node:assert/strict";
import { test } from "node:test";

// The helpers every device and installed-state module shares: the install
// guard, the filter comparison and the failure-to-DOMException runner.

const { DomErrorName, installedOrThrow } = await import("#src/web-apis/events/dom-exception.js");
const { delay } = await import("#src/web-apis/events/delay.js");
const { matchesFields, requireDependencies } = await import("./device-filter.ts");
const { guardedBy, guardedByFailure } = await import("./guarded.ts");

class SampleFailure extends Error {
  readonly isSerious = true;
}

test("installedOrThrow gives the state, or an InvalidStateError naming the installer", () => {
  const given = installedOrThrow({
    value: 7,
    subject: "Thing",
    installer: "installThing"
  });
  assert.equal(given, 7);
  const isExpected = (error: unknown) => error instanceof DOMException
    && error.name === DomErrorName.INVALID_STATE
    && error.message === "Things are not installed: call installThings() first";
  assert.throws(() => installedOrThrow({
    value: undefined,
    subject: "Things",
    isPlural: true,
    installer: "installThings"
  }), isExpected);
});

interface SampleFilter {
  vendor?: number;
  product?: number;
}

test("matchesFields compares only the given filter fields", () => {
  const fields = [["vendor", "vendorId"], ["product", "productId"]] as const;
  const none: SampleFilter = {};
  const info = {
     vendorId: 1,
     productId: 2 
  };
  assert.equal(
    matchesFields({
     info,
     filter: none,
     fields 
  }), true
  );
  assert.equal(
    matchesFields({
     info,
     filter: {
     ...none,
     vendor: 1 
  },
     fields 
  }), true
  );
  assert.equal(
    matchesFields({
     info,
     filter: {
     vendor: 1,
     product: 3 
  },
     fields 
  }), false
  );
});

test("requireDependencies rejects a field given without the one it needs", () => {
  const dependencies = [["product", "vendor"]] as const;
  const message = "product needs vendor";
  const none: SampleFilter = {};
  requireDependencies({
     filter: {
     product: 1,
     vendor: 2 
  },
     dependencies,
     message 
  });
  requireDependencies({
     filter: none,
     dependencies,
     message 
  });
  assert.throws(() => requireDependencies({
     filter: {
     ...none,
     product: 1 
  },
     dependencies,
     message 
  }), TypeError);
});

test("a guarded runner turns its failure into a DOMException and passes others through", async () => {
  const named = guardedBy(SampleFailure);
  await assert.rejects(
    named({
       work: () => Promise.reject(new SampleFailure("no")),
       name: DomErrorName.NOT_ALLOWED 
    }),
    error => error instanceof DOMException && error.name === DomErrorName.NOT_ALLOWED && error.message === "no"
  );
  const byFailure = guardedByFailure({
     failureClass: SampleFailure,
     nameOf: () => DomErrorName.NETWORK 
  });
  await assert.rejects(byFailure(() => Promise.reject(new SampleFailure("x"))), error => error instanceof DOMException && error.name === DomErrorName.NETWORK);
  const other = new RangeError("other");
  await assert.rejects(byFailure(() => Promise.reject(other)), error => error === other);
  assert.equal(await byFailure(() => Promise.resolve(3)), 3);
});

test("delay resolves early when its signal aborts", async () => {
  const controller = new AbortController();
  const waiting = delay({
     milliseconds: 60_000,
     signal: controller.signal 
  });
  controller.abort();
  await waiting;
});
