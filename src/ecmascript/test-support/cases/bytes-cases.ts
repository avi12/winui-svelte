import { called } from "#src/ecmascript/test-support/case.js";
import type { BuiltInCase } from "#src/ecmascript/test-support/case.js";

type Reading = NonNullable<Parameters<typeof Uint8Array.fromBase64>[1]>;

function fromBase64({ text, options }: {
  text: string;
  options?: Reading;
}) {
  try {
    return [...Uint8Array.fromBase64(text, options)];
  } catch (error) {
    return error instanceof Error ? error.name : error;
  }
}

function setFromBase64({ text, size, options }: {
  text: string;
  size: number;
  options?: Reading;
}) {
  const into = new Uint8Array(size).fill(9);
  try {
    const { read, written } = into.setFromBase64(text, options);
    return [read, written, [...into]];
  } catch (error) {
    return [error instanceof Error ? error.name : error, [...into]];
  }
}

function errorsOf(calls: readonly (() => unknown)[]) {
  return calls.map(call => {
    try {
      return call();
    } catch (error) {
      return error instanceof Error ? error.name : error;
    }
  });
}


/** The base64 and hexadecimal methods of `Uint8Array`. */
export const bytesCases: readonly BuiltInCase[] = [
  {
    name: "toBase64 pads, and leaves the padding out when asked",
    run: () => [[], [1], [1, 2], [1, 2, 3]].flatMap(bytes => {
      const array = new Uint8Array(bytes);
      return [array.toBase64(), array.toBase64({ omitPadding: true })];
    }),
    gives: ["", "", "AQ==", "AQ", "AQI=", "AQI", "AQID", "AQID"]
  }, {
    name: "toBase64 writes either alphabet",
    run() {
      const array = new Uint8Array([0xfb, 0xff, 0xbf, 0xfe]);
      return [array.toBase64(), array.toBase64({ alphabet: "base64url" })];
    },
    gives: ["+/+//g==", "-_-__g=="]
  }, {
    name: "toBase64 and toHex write a view alone, not its whole buffer",
    run() {
      const view = new Uint8Array([1, 2, 171, 4]).subarray(1, 3);
      return [view.toBase64(), view.toHex()];
    },
    gives: ["Aqs=", "02ab"]
  }, {
    name: "toBase64 refuses a wrong option, options that are none, and another this",
    run: () => errorsOf([
      () => called({
        method: Uint8Array.prototype.toBase64,
        self: new Uint8Array(1),
        parameters: [{ alphabet: "base32" }]
      }),
      () => called({
        method: Uint8Array.prototype.toBase64,
        self: new Uint8Array(1),
        parameters: [null]
      }),
      () => called({
        method: Uint8Array.prototype.toBase64,
        self: new Uint8ClampedArray(1),
        parameters: []
      }),
      () => called({
        method: Uint8Array.prototype.toHex,
        self: [1],
        parameters: []
      })
    ]),
    gives: ["TypeError", "TypeError", "TypeError", "TypeError"]
  }, {
    name: "an array whose buffer was taken away is refused",
    run() {
      const array = new Uint8Array([1, 2]);
      structuredClone(array.buffer, { transfer: [array.buffer] });
      return errorsOf([() => array.toHex(), () => array.toBase64(), () => array.setFromHex("00"), () => array.setFromBase64("AA==")]);
    },
    gives: ["TypeError", "TypeError", "TypeError", "TypeError"]
  }, {
    name: "fromBase64 reads whole groups, either padding and whitespace",
    run: () => ["", "AQID", "AQI=", "AQI", "AQ==", "AQ", " A\tQ\nI\f=\r", "AQ = ="].map(text => fromBase64({ text })),
    gives: [[], [1, 2, 3], [1, 2], [1, 2], [1], [1], [1, 2], [1]]
  }, {
    name: "fromBase64 refuses what is no base64",
    run: () => ["A", "AQIDB", "AQ=", "=", "A=", "AQ===", "AQI==", "AQ==AQ==", "AQ!D", "-_-_", "AQID=", "AQ\u00A0ID", "AQ=x", "AQ_D", "AQ\u0141D", "AQI\u017F"].map(text => fromBase64({ text })),
    gives: Array.from({ length: 16 }, () => "SyntaxError")
  }, {
    name: "fromBase64 reads the other alphabet, and only that one",
    run: () => ["-_-_", "+/+/"].map(text => fromBase64({
      text,
      options: {
         alphabet: "base64url" 
      }
    })),
    gives: [[251, 255, 191], "SyntaxError"]
  }, {
    name: "a strict reading wants the padding and no spare bits",
    run: () => ["AQ==", "AQ", "AR==", "AQI=", "AQI", "AQJ="].map(text => fromBase64({
      text,
      options: {
         lastChunkHandling: "strict" 
      }
    })),
    gives: [[1], "SyntaxError", "SyntaxError", [1, 2], "SyntaxError", "SyntaxError"]
  }, {
    name: "a loose reading drops spare bits",
    run: () => ["AR==", "AR", "AQJ="].map(text => fromBase64({ text })),
    gives: [[1], [1], [1, 2]]
  }, {
    name: "a reading that stops before a part leaves it",
    run: () => ["AQIDB", "AQIDBA", "AQIDBA=", "AQIDBA==", "AQID", "A", "=", "AQIDBAU"].map(text => fromBase64({
      text,
      options: {
         lastChunkHandling: "stop-before-partial" 
      }
    })),
    gives: [[1, 2, 3], [1, 2, 3], [1, 2, 3], [1, 2, 3, 4], [1, 2, 3], [], "SyntaxError", [1, 2, 3]]
  }, {
    name: "fromBase64 wants a string, options and words it knows",
    run: () => errorsOf([
      () => called({
        method: Uint8Array.fromBase64,
        self: Uint8Array,
        parameters: [1]
      }),
      () => called({
        method: Uint8Array.fromBase64,
        self: Uint8Array,
        parameters: [{ toString: () => "AQID" }]
      }),
      () => called({
        method: Uint8Array.fromBase64,
        self: Uint8Array,
        parameters: ["", "base64"]
      }),
      () => called({
        method: Uint8Array.fromBase64,
        self: Uint8Array,
        parameters: ["", { alphabet: "hex" }]
      }),
      () => called({
        method: Uint8Array.fromBase64,
        self: Uint8Array,
        parameters: ["", { lastChunkHandling: "lax" }]
      })
    ]),
    gives: ["TypeError", "TypeError", "TypeError", "TypeError", "TypeError"]
  }, {
    name: "the options are read in order, and each once",
    run() {
      const read: string[] = [];
      const options = new Proxy({}, {
        get(_, key) {
          read.push(String(key));
          return undefined;
        }
      });
      Uint8Array.fromBase64("", options);
      new Uint8Array(1).toBase64(options);
      return read;
    },
    gives: ["alphabet", "lastChunkHandling", "alphabet", "omitPadding"]
  }, {
    name: "setFromBase64 says what it read and wrote, and leaves the rest",
    run: () => [
      setFromBase64({
        text: "AQID",
        size: 5
      }), setFromBase64({
        text: "AQ== ",
        size: 2
      }), setFromBase64({
        text: "",
        size: 1
      })
    ],
    gives: [[4, 3, [1, 2, 3, 9, 9]], [5, 1, [1, 9]], [0, 0, [9]]]
  }, {
    name: "setFromBase64 writes the groups that fit whole",
    run: () => [
      setFromBase64({
        text: "AQIDBAUG",
        size: 5
      }), setFromBase64({
        text: "AQIDBAU=",
        size: 5
      }), setFromBase64({
        text: "AQIDBA==",
        size: 4
      }), setFromBase64({
        text: "AQIDBAUG",
        size: 0
      }), setFromBase64({
        text: "AQIDBAU",
        size: 4
      })
    ],
    gives: [[4, 3, [1, 2, 3, 9, 9]], [8, 5, [1, 2, 3, 4, 5]], [8, 4, [1, 2, 3, 4]], [0, 0, []], [4, 3, [1, 2, 3, 9]]]
  }, {
    name: "setFromBase64 writes what comes before an error",
    run: () => setFromBase64({
      text: "AQID!!!!",
      size: 5
    }),
    gives: ["SyntaxError", [1, 2, 3, 9, 9]]
  }, {
    name: "setFromBase64 reads nothing once the array is full",
    run: () => ["AQID ", "AQID!!!!"].map(text => setFromBase64({
      text,
      size: 3
    })),
    gives: [[4, 3, [1, 2, 3]], [4, 3, [1, 2, 3]]],
    enginesDiffer: "V8 and JavaScriptCore read on to the end of the text, and throw for what is no base64 there"
  }, {
    name: "fromHex reads pairs of digits in either case",
    run: () => [[...Uint8Array.fromHex("00ffAb")], [...Uint8Array.fromHex("")]],
    gives: [[0, 255, 171], []]
  }, {
    name: "fromHex refuses the rest",
    run: () => errorsOf([
      () => Uint8Array.fromHex("0"),
      () => Uint8Array.fromHex("0g"),
      () => Uint8Array.fromHex(" 0"),
      () => Uint8Array.fromHex("0x"),
      () => Uint8Array.fromHex("0\n"),
      () => Uint8Array.fromHex("\uFF100"),
      () => Uint8Array.fromHex("\u0130\u0131"),
      () => called({
        method: Uint8Array.fromHex,
        self: Uint8Array,
        parameters: [10]
      })
    ]),
    gives: ["SyntaxError", "SyntaxError", "SyntaxError", "SyntaxError", "SyntaxError", "SyntaxError", "SyntaxError", "TypeError"]
  }, {
    name: "setFromHex writes what fits, and what comes before an error",
    run() {
      const into = new Uint8Array(3);
      const { read, written } = into.setFromHex("01020304");
      const short = new Uint8Array(3);
      const uneven = new Uint8Array(3);
      const errors = errorsOf([() => short.setFromHex("0a0bzz"), () => uneven.setFromHex("0a0")]);
      return [read, written, [...into], errors, [...short], [...uneven]];
    },
    gives: [6, 3, [1, 2, 3], ["SyntaxError", "SyntaxError"], [10, 11, 0], [0, 0, 0]]
  }, {
    name: "every byte goes there and back",
    run() {
      const all = Uint8Array.from({ length: 256 }, (_, i) => i);
      return [
        Uint8Array.fromBase64(all.toBase64()).toHex() === all.toHex(),
        Uint8Array.fromBase64(all.toBase64({ alphabet: "base64url" }), { alphabet: "base64url" }).toHex() === all.toHex(),
        Uint8Array.fromHex(all.toHex()).toBase64() === all.toBase64()
      ];
    },
    gives: [true, true, true]
  }, {
    name: "what is made is a plain Uint8Array of its own buffer",
    run() {
      const made = called({
        method: Uint8Array.fromBase64,
        self: Buffer,
        parameters: ["AQID"]
      });
      return made instanceof Uint8Array && [Object.getPrototypeOf(made) === Uint8Array.prototype, made.buffer.byteLength];
    },
    gives: [true, 3]
  }
];
