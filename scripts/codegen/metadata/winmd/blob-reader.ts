const NULL_STRING_MARKER = 0xff;

const BYTE_BITS = 8;

const ONE_BYTE_LENGTH_FLAG = 0x80;

const TWO_BYTE_LENGTH_FLAG = 0x40;

const TWO_BYTE_LENGTH_MASK = 0x3f;

const FOUR_BYTE_LENGTH_MASK = 0x1f;

const TRAILING_LENGTH_BYTES = 3;

export class BlobReader {
  readonly bytes: Uint8Array;
  position: number;

  constructor(bytes: Uint8Array, position = 0) {
    this.bytes = bytes;
    this.position = position;
  }

  get isDone() {
    return this.position >= this.bytes.length;
  }

  byte() {
    const value = this.bytes[this.position] ?? 0;
    this.position++;
    return value;
  }

  // A length or count: 1, 2 or 4 bytes, by the leading bits of the first.
  compressed() {
    const first = this.byte();
    const isOneByte = (first & ONE_BYTE_LENGTH_FLAG) === 0;
    if (isOneByte) {
      return first;
    }

    const isTwoBytes = (first & TWO_BYTE_LENGTH_FLAG) === 0;
    if (isTwoBytes) {
      return ((first & TWO_BYTE_LENGTH_MASK) << BYTE_BITS) | this.byte();
    }

    let value = first & FOUR_BYTE_LENGTH_MASK;
    for (let index = 0; index < TRAILING_LENGTH_BYTES; index++) {
      value = (value << BYTE_BITS) | this.byte();
    }

    return value;
  }

  integer(width: number) {
    let value = 0;
    for (let index = 0; index < width; index++) {
      value += this.byte() * 2 ** (BYTE_BITS * index);
    }

    return value;
  }

  text() {
    const isNull = this.bytes[this.position] === NULL_STRING_MARKER;
    if (isNull) {
      this.position++;
      return null;
    }

    const length = this.compressed();
    const text = Buffer.from(this.bytes.subarray(this.position, this.position + length)).toString("utf8");
    this.position += length;
    return text;
  }
}
