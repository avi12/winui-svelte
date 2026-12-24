import { Alphabet, decodeBase64, decodeHex, LastChunk } from "./decoding.ts";
import type { Decoded } from "./decoding.ts";
import type { BuiltIn, Invocation } from "#src/ecmascript/built-in.js";
import { optionsOf, wordOption } from "#src/ecmascript/values.js";
import type { AnyObject } from "#src/ecmascript/values.js";

const TYPED_ARRAY = "Uint8Array";
const PADDING = /=+$/u;

// The engine's own check: one of another kind, or whose buffer is gone, is a TypeError
function bytesThis(self: unknown) {
  const isBytes = self instanceof Uint8Array && self[Symbol.toStringTag] === TYPED_ARRAY;
  if (!isBytes) {
    throw new TypeError("the method was not called on a Uint8Array");
  }

  Uint8Array.prototype.keys.call(self);
  return self;
}

function textOf(value: unknown) {
  if (typeof value !== "string") {
    throw new TypeError("the text must be a string");
  }

  return value;
}

function alphabetOf(options: AnyObject) {
  return wordOption({
    options,
    key: "alphabet",
    words: [Alphabet.BASE64, Alphabet.BASE64_URL]
  });
}

function readingOf(written: unknown) {
  const options = optionsOf(written);
  return {
    alphabet: alphabetOf(options),
    lastChunk: wordOption({
      options,
      key: "lastChunkHandling",
      words: [LastChunk.LOOSE, LastChunk.STRICT, LastChunk.STOP_BEFORE_PARTIAL]
    })
  };
}

function encoded({ bytes, encoding }: {
  readonly bytes: Uint8Array;
  readonly encoding: "base64" | "hex";
}) {
  return Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength).toString(encoding);
}

function toBase64({ self, parameters: [written] }: Invocation) {
  const bytes = bytesThis(self);
  const options = optionsOf(written);
  const alphabet = alphabetOf(options);
  const isUnpadded = Boolean(
    options["omitPadding"]
  );
  // An option's getter may have taken the buffer away
  const text = encoded({
    bytes: bytesThis(bytes),
    encoding: "base64"
  });
  const padded = alphabet === Alphabet.BASE64 ? text : text.replaceAll("+", "-").replaceAll("/", "_");
  return isUnpadded ? padded.replace(PADDING, "") : padded;
}

function toHex({ self }: Invocation) {
  return encoded({
    bytes: bytesThis(self),
    encoding: "hex"
  });
}

function whole({ bytes, error }: Decoded) {
  if (error !== undefined) {
    throw error;
  }

  return new Uint8Array(bytes);
}

function fromBase64({ parameters: [string, written] }: Invocation) {
  return whole(
    decodeBase64({
    text: textOf(string),
    ...readingOf(written),
    maxLength: Infinity
  })
  );
}

function fromHex({ parameters: [string] }: Invocation) {
  return whole(
    decodeHex({
    text: textOf(string),
    maxLength: Infinity
  })
  );
}

// What was decoded before an error is written all the same
function written({ into, decoded: { read, bytes, error } }: {
  readonly into: Uint8Array;
  readonly decoded: Decoded;
}) {
  into.set(bytes);

  if (error !== undefined) {
    throw error;
  }

  return {
    read,
    written: bytes.length
  };
}

function setFromBase64({ self, parameters: [string, options] }: Invocation) {
  const into = bytesThis(self);
  const text = textOf(string);
  const reading = readingOf(options);
  return written({
    into: bytesThis(into),
    decoded: decodeBase64({
      text,
      ...reading,
      maxLength: into.length
    })
  });
}

function setFromHex({ self, parameters: [string] }: Invocation) {
  const into = bytesThis(self);
  return written({
    into,
    decoded: decodeHex({
      text: textOf(string),
      maxLength: into.length
    })
  });
}

/** The base64 and hexadecimal methods of `Uint8Array`. */
export function bytesBuiltIns() {
  const statics = {
    owner: "Uint8Array",
    target: Uint8Array
  };
  const methods = {
    owner: "Uint8Array.prototype",
    target: Uint8Array.prototype
  };
  return [
    {
      ...statics,
      name: "fromBase64",
      length: 1,
      call: fromBase64
    }, {
      ...statics,
      name: "fromHex",
      length: 1,
      call: fromHex
    }, {
      ...methods,
      name: "toBase64",
      length: 0,
      call: toBase64
    }, {
      ...methods,
      name: "toHex",
      length: 0,
      call: toHex
    }, {
      ...methods,
      name: "setFromBase64",
      length: 1,
      call: setFromBase64
    }, {
      ...methods,
      name: "setFromHex",
      length: 1,
      call: setFromHex
    }
  ] satisfies BuiltIn[];
}
