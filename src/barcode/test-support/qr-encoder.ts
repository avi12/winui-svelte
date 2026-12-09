import { BitMatrix } from "#src/barcode/test-support/bit-matrix.js";
import { alphaPower, multiply } from "#src/barcode/test-support/galois-field.js";
import { blockLayout, codewordCount } from "#src/barcode/test-support/qr-layout.js";
import { dimensionOfVersion, ErrorCorrectionLevel } from "#src/barcode/test-support/qr-tables.js";
import { drawFormat, drawFunctionPatterns, drawVersion, ModuleGrid, placeData, VERSION_INFO_FIRST } from "#src/barcode/test-support/qr-drawing.js";

// A minimal QR encoder (model 2) written from ISO/IEC 18004, only to make
// symbols for the decoder's tests. It draws the function patterns on its own
// and shares only the block table, the field arithmetic and the format word
// with the decoder; the Python-made fixtures check those.

const ALPHANUMERIC = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ $%*+-./:";

const PAD_BYTES = [0xec, 0x11];

const COUNT_BITS = {
  numeric: [10, 12, 14],
  alphanumeric: [9, 11, 13],
  byte: [8, 16, 16]
};

const LARGEST_VERSION = 40;

export interface EncodeOptions {
  readonly text: string;
  readonly level?: number;
  readonly version?: number;
  readonly mask?: number;
}

class BitBuffer {
  readonly bits: number[] = [];

  append({ value, count }: {
    readonly value: number;
    readonly count: number;
  }) {
    for (let i = count - 1; i >= 0; i--) {
      this.bits.push(Math.floor(value / 2 ** i) % 2);
    }
  }
}

function countBits({ mode, version }: {
  readonly mode: keyof typeof COUNT_BITS;
  readonly version: number;
}) {
  const index = Number(version > 9) + Number(version > 26);
  return COUNT_BITS[mode][index] ?? 8;
}

function numericSegment({ text, buffer, version }: {
  readonly text: string;
  readonly buffer: BitBuffer;
  readonly version: number;
}) {
  buffer.append({
    value: 1,
    count: 4
  });
  buffer.append({
    value: text.length,
    count: countBits({
      mode: "numeric",
      version
    })
  });
  for (let i = 0; i < text.length; i += 3) {
    const group = text.slice(i, i + 3);
    buffer.append({
      value: Number(group),
      count: group.length * 3 + 1
    });
  }
}

function alphanumericSegment({ text, buffer, version }: {
  readonly text: string;
  readonly buffer: BitBuffer;
  readonly version: number;
}) {
  buffer.append({
    value: 2,
    count: 4
  });
  buffer.append({
    value: text.length,
    count: countBits({
      mode: "alphanumeric",
      version
    })
  });
  for (let i = 0; i < text.length; i += 2) {
    const pair = text.slice(i, i + 2);
    const isPair = pair.length === 2;
    const first = ALPHANUMERIC.indexOf(pair.charAt(0));
    buffer.append({
      value: isPair ? first * ALPHANUMERIC.length + ALPHANUMERIC.indexOf(pair.charAt(1)) : first,
      count: isPair ? 11 : 6
    });
  }
}

function byteSegment({ text, buffer, version }: {
  readonly text: string;
  readonly buffer: BitBuffer;
  readonly version: number;
}) {
  const bytes = new TextEncoder().encode(text);
  buffer.append({
    value: 4,
    count: 4
  });
  buffer.append({
    value: bytes.length,
    count: countBits({
      mode: "byte",
      version
    })
  });
  for (const byte of bytes) {
    buffer.append({
      value: byte,
      count: 8
    });
  }
}

function segmentOf({ text, version }: {
  readonly text: string;
  readonly version: number;
}) {
  const buffer = new BitBuffer();
  const isNumeric = /^[0-9]+$/u.test(text);
  const isAlphanumeric = Array.from(text).every(character => ALPHANUMERIC.includes(character));
  if (isNumeric) {
    numericSegment({
      text,
      buffer,
      version
    });
  } else if (isAlphanumeric) {
    alphanumericSegment({
      text,
      buffer,
      version
    });
  } else {
    byteSegment({
      text,
      buffer,
      version
    });
  }

  return buffer;
}

function dataCodewordsOf({ buffer, capacity }: {
  readonly buffer: BitBuffer;
  readonly capacity: number;
}) {
  const bits = [...buffer.bits];
  const terminator = Math.min(4, capacity * 8 - bits.length);
  bits.push(...Array.from({ length: terminator }, () => 0));
  while (bits.length % 8 !== 0) {
    bits.push(0);
  }
  const bytes: number[] = [];
  for (let i = 0; i < bits.length; i += 8) {
    let value = 0;
    for (const bit of bits.slice(i, i + 8)) {
      value = value * 2 + bit;
    }
    bytes.push(value);
  }
  for (let i = 0; bytes.length < capacity; i++) {
    bytes.push(PAD_BYTES[i % 2] ?? 0);
  }
  return bytes;
}

function parityOf({ data, count }: {
  readonly data: readonly number[];
  readonly count: number;
}) {
  let generator = [1];
  for (let power = 0; power < count; power++) {
    const next = Array.from({ length: generator.length + 1 }, () => 0);
    for (const [i, coefficient] of generator.entries()) {
      next[i + 1] = (next[i + 1] ?? 0) ^ coefficient;
      next[i] = (next[i] ?? 0) ^ multiply({
        left: coefficient,
        right: alphaPower(power)
      });
    }
    generator = next;
  }
  // The generator is lowest degree first and monic; divide data * x^count by it.
  const remainder = Array.from({ length: count }, () => 0);
  for (const byte of data) {
    const factor = byte ^ (remainder.shift() ?? 0);
    remainder.push(0);
    for (let i = 0; i < count; i++) {
      remainder[i] = (remainder[i] ?? 0) ^ multiply({
        left: generator[count - 1 - i] ?? 0,
        right: factor
      });
    }
  }
  return remainder;
}

function interleave({ data, version, level }: {
  readonly data: readonly number[];
  readonly version: number;
  readonly level: number;
}) {
  const { parity, dataSizes } = blockLayout({
    version,
    level
  });
  const blocks: number[][] = [];
  const parities: number[][] = [];
  let offset = 0;
  for (const size of dataSizes) {
    const block = data.slice(offset, offset + size);
    offset += size;
    blocks.push(block);
    parities.push(
      parityOf({
        data: block,
        count: parity
      })
    );
  }
  const result: number[] = [];
  for (let i = 0; i < Math.max(...dataSizes); i++) {
    const column = blocks.flatMap(block => i < block.length ? [block[i] ?? 0] : []);
    result.push(...column);
  }
  for (let i = 0; i < parity; i++) {
    result.push(...parities.map(block => block[i] ?? 0));
  }
  return result;
}

export function encodeQr(options: EncodeOptions) {
  const level = options.level ?? ErrorCorrectionLevel.MEDIUM;
  const mask = options.mask ?? 2;
  function capacityOf(candidate: number) {
    const { parity, dataSizes } = blockLayout({
      version: candidate,
      level
    });
    return codewordCount(candidate) - parity * dataSizes.length;
  }
  let version = options.version ?? 1;
  let buffer = segmentOf({
    text: options.text,
    version
  });
  const isFixed = options.version !== undefined;
  while (!isFixed && version < LARGEST_VERSION && buffer.bits.length > capacityOf(version) * 8) {
    version++;
    buffer = segmentOf({
      text: options.text,
      version
    });
  }
  const isTooLarge = buffer.bits.length > capacityOf(version) * 8;
  if (isTooLarge) {
    throw new RangeError("the text does not fit the symbol");
  }

  const data = dataCodewordsOf({
    buffer,
    capacity: capacityOf(version)
  });
  const symbol = new ModuleGrid(dimensionOfVersion(version));
  drawFunctionPatterns({
    symbol,
    version
  });
  drawFormat({
    symbol,
    level,
    mask
  });
  const hasVersionInfo = version >= VERSION_INFO_FIRST;
  if (hasVersionInfo) {
    drawVersion({
      symbol,
      version
    });
  }

  placeData({
    symbol,
    codewords: interleave({
      data,
      version,
      level
    }),
    mask
  });
  const grid = new BitMatrix({
    width: symbol.dimension,
    height: symbol.dimension
  });
  for (const [y, row] of symbol.dark.entries()) {
    for (const [x, isDark] of row.entries()) {
      if (isDark) {
        grid.setBlack({
          x,
          y
        });
      }
    }
  }
  return {
    grid,
    version
  };
}
