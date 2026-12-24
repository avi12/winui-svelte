import { isObject } from "#src/ecmascript/values.js";

/** What a finished proposal added to the standard library, by where a script finds it. */
export interface BuiltInProposal {
  /** Its name in `proposals.json`. */
  readonly proposal: string;
  /** Each function, class and object it added, as a path from the global object. */
  readonly paths: readonly string[];
}

/** Every finished proposal that added something an engine can be asked for. */
export const builtInProposals: readonly BuiltInProposal[] = [
  {
    proposal: "Explicit Resource Management",
    paths: ["Symbol.dispose", "Symbol.asyncDispose", "DisposableStack", "AsyncDisposableStack", "SuppressedError"]
  }, {
    proposal: "iterator chunking",
    paths: ["Iterator.prototype.chunks", "Iterator.prototype.windows"]
  }, {
    proposal: "Iterator Includes",
    paths: ["Iterator.prototype.includes"]
  }, {
    proposal: "Iterator Join",
    paths: ["Iterator.prototype.join"]
  }, {
    proposal: "Joint Iteration",
    paths: ["Iterator.zip", "Iterator.zipKeyed"]
  }, {
    proposal: "Temporal",
    paths: ["Temporal", "Date.prototype.toTemporalInstant"]
  }, {
    proposal: "Atomics.pause",
    paths: ["Atomics.pause"]
  }, {
    proposal: "Upsert",
    paths: ["Map.prototype.getOrInsert", "Map.prototype.getOrInsertComputed", "WeakMap.prototype.getOrInsert", "WeakMap.prototype.getOrInsertComputed"]
  }, {
    proposal: "Iterator Sequencing",
    paths: ["Iterator.concat"]
  }, {
    proposal: "Uint8Array to/from Base64",
    paths: [
      "Uint8Array.fromBase64",
      "Uint8Array.fromHex",
      "Uint8Array.prototype.toBase64",
      "Uint8Array.prototype.toHex",
      "Uint8Array.prototype.setFromBase64",
      "Uint8Array.prototype.setFromHex"
    ]
  }, {
    proposal: "Math.sumPrecise",
    paths: ["Math.sumPrecise"]
  }, {
    proposal: "JSON.parse source text access",
    paths: ["JSON.rawJSON", "JSON.isRawJSON"]
  }, {
    proposal: "Error.isError",
    paths: ["Error.isError"]
  }, {
    proposal: "Array.fromAsync",
    paths: ["Array.fromAsync"]
  }, {
    proposal: "RegExp.escape",
    paths: ["RegExp.escape"]
  }, {
    proposal: "Float16 on TypedArrays, DataView, Math.f16round",
    paths: ["Float16Array", "DataView.prototype.getFloat16", "DataView.prototype.setFloat16", "Math.f16round"]
  }, {
    proposal: "Promise.try",
    paths: ["Promise.try"]
  }, {
    proposal: "Sync Iterator helpers",
    paths: ["from", "prototype.map", "prototype.filter", "prototype.take", "prototype.drop", "prototype.flatMap", "prototype.reduce", "prototype.toArray", "prototype.forEach", "prototype.some", "prototype.every", "prototype.find"].map(name => `Iterator.${name}`)
  }, {
    proposal: "New Set methods",
    paths: ["union", "intersection", "difference", "symmetricDifference", "isSubsetOf", "isSupersetOf", "isDisjointFrom"].map(name => `Set.prototype.${name}`)
  }, {
    proposal: "ArrayBuffer transfer",
    paths: ["ArrayBuffer.prototype.transfer", "ArrayBuffer.prototype.transferToFixedLength", "ArrayBuffer.prototype.detached"]
  }, {
    proposal: "Promise.withResolvers",
    paths: ["Promise.withResolvers"]
  }, {
    proposal: "Array Grouping",
    paths: ["Object.groupBy", "Map.groupBy"]
  }, {
    proposal: "Resizable and growable ArrayBuffers",
    paths: ["ArrayBuffer.prototype.resize", "ArrayBuffer.prototype.resizable", "ArrayBuffer.prototype.maxByteLength", "SharedArrayBuffer.prototype.grow"]
  }, {
    proposal: "Atomics.waitAsync",
    paths: ["Atomics.waitAsync"]
  }, {
    proposal: "Well-Formed Unicode Strings",
    paths: ["String.prototype.isWellFormed", "String.prototype.toWellFormed"]
  }, {
    proposal: "Change Array by Copy",
    paths: ["toReversed", "toSorted", "toSpliced", "with"].map(name => `Array.prototype.${name}`)
  }, {
    proposal: "Array find from last",
    paths: ["Array.prototype.findLast", "Array.prototype.findLastIndex"]
  }, {
    proposal: "Accessible Object.prototype.hasOwnProperty",
    paths: ["Object.hasOwn"]
  }, {
    proposal: ".at()",
    paths: ["Array.prototype.at", "String.prototype.at", "Uint8Array.prototype.at"]
  }, {
    proposal: "WeakRefs",
    paths: ["WeakRef", "FinalizationRegistry"]
  }, {
    proposal: "Promise.any",
    paths: ["Promise.any", "AggregateError"]
  }, {
    proposal: "String.prototype.replaceAll",
    paths: ["String.prototype.replaceAll"]
  }, {
    proposal: "globalThis",
    paths: ["globalThis"]
  }, {
    proposal: "Promise.allSettled",
    paths: ["Promise.allSettled"]
  }, {
    proposal: "BigInt",
    paths: ["BigInt", "BigInt64Array", "BigUint64Array"]
  }, {
    proposal: "String.prototype.matchAll",
    paths: ["String.prototype.matchAll"]
  }, {
    proposal: "Array.prototype.{flat,flatMap}",
    paths: ["Array.prototype.flat", "Array.prototype.flatMap"]
  }, {
    proposal: "String.prototype.{trimStart,trimEnd}",
    paths: ["String.prototype.trimStart", "String.prototype.trimEnd"]
  }, {
    proposal: "Object.fromEntries",
    paths: ["Object.fromEntries"]
  }, {
    proposal: "Symbol.prototype.description",
    paths: ["Symbol.prototype.description"]
  }, {
    proposal: "Promise.prototype.finally",
    paths: ["Promise.prototype.finally"]
  }, {
    proposal: "Shared memory and atomics",
    paths: ["SharedArrayBuffer", "Atomics"]
  }, {
    proposal: "Object.getOwnPropertyDescriptors",
    paths: ["Object.getOwnPropertyDescriptors"]
  }, {
    proposal: "String padding",
    paths: ["String.prototype.padStart", "String.prototype.padEnd"]
  }, {
    proposal: "Object.values/Object.entries",
    paths: ["Object.values", "Object.entries"]
  }, {
    proposal: "Array.prototype.includes",
    paths: ["Array.prototype.includes"]
  }
];

/** The finished proposals that are no syntax and added nothing to ask for: they changed what was there. */
export const BEHAVIOUR_ONLY: Readonly<Record<string, string>> = {
  "Dynamic Code Brand Checks": "lets a browser take a trusted object as code, which no runtime of this package has",
  "Redeclarable global eval-introduced vars": "scripts with eval, and every module of an app is strict",
  "Symbols as WeakMap keys": "a key of another kind",
  "Error Cause": "an option of the constructor",
  "Well-formed JSON.stringify": "what it writes for half a character",
  "Function.prototype.toString revision": "what it writes"
};

// A getter of a prototype throws when it is read on the prototype itself, so its descriptor is asked for
function hasPath(path: string) {
  let owner: unknown = globalThis;
  for (const name of path.split(".")) {
    if (!isObject(owner)) {
      return false;
    }

    const isMissing = !(name in owner);
    if (isMissing) {
      return false;
    }

    owner = Object.getOwnPropertyDescriptor(owner, name)?.value;
  }

  return true;
}

/** Every built-in the running engine lacks. */
export function missingBuiltIns() {
  return builtInProposals.flatMap(({ paths }) => paths).filter(path => !hasPath(path));
}
