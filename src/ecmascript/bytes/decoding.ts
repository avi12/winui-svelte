/** What a decoder gives back: how much of the text it read, the bytes, and what stopped it. */
export interface Decoded {
  readonly read: number;
  readonly bytes: Uint8Array;
  readonly error?: SyntaxError;
}

/** How the last characters of a base64 text are read when they are not a whole group of four. */
export const LastChunk = {
  LOOSE: "loose",
  STRICT: "strict",
  STOP_BEFORE_PARTIAL: "stop-before-partial"
} as const;
/** The values of `LastChunk`. */
export type LastChunk = typeof LastChunk[keyof typeof LastChunk];

/** The two alphabets of base64. */
export const Alphabet = {
  BASE64: "base64",
  BASE64_URL: "base64url"
} as const;
/** The values of `Alphabet`. */
export type Alphabet = typeof Alphabet[keyof typeof Alphabet];

const SHARED_CHARACTERS = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
const LAST_CHARACTERS = {
  [Alphabet.BASE64]: "+/",
  [Alphabet.BASE64_URL]: "-_"
} as const satisfies Record<Alphabet, string>;
const WHITESPACE = /[^\t\n\f\r ]/gu;
const PADDING = "=";
const CHUNK_CHARACTERS = 4;
const CHUNK_BYTES = 3;
const BITS_PER_CHARACTER = 6;
const BITS_PER_BYTE = 8;
const BYTE_MASK = 0xff;

const HEXITS_PER_BYTE = 2;
const NOT_HEXIT = /[^\da-f]/iu;

class Base64Reader {
  private readonly text: string;
  private readonly values: ReadonlyMap<string, number>;
  private readonly lastChunk: LastChunk;
  private readonly bytes: Uint8Array;
  private position = 0;
  private read = 0;
  private written = 0;
  private chunk: number[] = [];

  constructor({ text, alphabet, lastChunk, maxLength }: Base64Input) {
    this.text = text;
    this.lastChunk = lastChunk;
    this.values = new Map(Array.from(`${SHARED_CHARACTERS}${LAST_CHARACTERS[alphabet]}`, (character, i) => [character, i]));
    this.bytes = new Uint8Array(Math.min(maxLength, Math.ceil(text.length / CHUNK_CHARACTERS) * CHUNK_BYTES));
  }

  run(maxLength: number) {
    while (this.written < maxLength) {
      this.skipWhitespace();
      const character = this.text.charAt(this.position);
      if (character === "") {
        return this.finishAtEnd();
      }

      if (character === PADDING) {
        return this.finishAtPadding();
      }

      const value = this.values.get(character);
      if (value === undefined) {
        return this.failed(`"${character}" is not a character of this base64 alphabet`);
      }

      // A chunk that would not fit whole is left unread
      const remaining = maxLength - this.written;
      const isOverfull = this.chunk.length > remaining && remaining < CHUNK_BYTES;
      if (isOverfull) {
        return this.finished();
      }

      this.position += 1;
      this.chunk.push(value);

      if (this.chunk.length === CHUNK_CHARACTERS) {
        this.writeChunk();
        this.read = this.position;
      }
    }

    return this.finished();
  }

  private skipWhitespace() {
    WHITESPACE.lastIndex = this.position;
    this.position = WHITESPACE.exec(this.text)?.index ?? this.text.length;
  }

  // The bytes of the characters held, and the bits left over, which a strict reader wants to be zero
  private writeChunk() {
    let bits = 0;
    for (const value of this.chunk) {
      bits = bits << BITS_PER_CHARACTER | value;
    }

    let surplus = this.chunk.length * BITS_PER_CHARACTER;
    while (surplus >= BITS_PER_BYTE) {
      surplus -= BITS_PER_BYTE;
      this.bytes[this.written] = bits >> surplus & BYTE_MASK;
      this.written += 1;
    }

    this.chunk = [];
  }

  private hasSurplusBits() {
    const last = this.chunk.at(-1) ?? 0;
    const surplus = this.chunk.length * BITS_PER_CHARACTER % BITS_PER_BYTE;
    return last % 2 ** surplus !== 0;
  }

  private finishAtEnd() {
    if (this.chunk.length > 0) {
      if (this.lastChunk === LastChunk.STOP_BEFORE_PARTIAL) {
        return this.finished();
      }

      const isIncomplete = this.lastChunk === LastChunk.STRICT || this.chunk.length === 1;
      if (isIncomplete) {
        return this.failed("the base64 text ends inside a group of four characters");
      }

      this.writeChunk();
    }

    this.read = this.text.length;
    return this.finished();
  }

  private finishAtPadding() {
    const isMisplaced = this.chunk.length < 2;
    if (isMisplaced) {
      return this.failed("the padding of the base64 text is misplaced");
    }

    this.position += 1;
    this.skipWhitespace();
    const canHaveSecond = this.chunk.length === 2;
    if (canHaveSecond) {
      const isAtEnd = this.position === this.text.length;
      if (isAtEnd) {
        return this.lastChunk === LastChunk.STOP_BEFORE_PARTIAL ? this.finished() : this.failed("the base64 text lacks a padding character");
      }

      if (this.text.charAt(this.position) === PADDING) {
        this.position += 1;
        this.skipWhitespace();
      }
    }

    const hasMore = this.position < this.text.length;
    if (hasMore) {
      return this.failed("the base64 text goes on after its padding");
    }

    const isInexact = this.lastChunk === LastChunk.STRICT && this.hasSurplusBits();
    if (isInexact) {
      return this.failed("the last character of the base64 text holds bits past the last byte");
    }

    this.writeChunk();
    this.read = this.text.length;
    return this.finished();
  }

  private finished() {
    return {
      read: this.read,
      bytes: this.bytes.subarray(0, this.written)
    } satisfies Decoded;
  }

  private failed(message: string) {
    return {
      ...this.finished(),
      error: new SyntaxError(message)
    } satisfies Decoded;
  }
}

/** A base64 text to decode, and how. */
export interface Base64Input {
  readonly text: string;
  readonly alphabet: Alphabet;
  readonly lastChunk: LastChunk;
  /** The most bytes there is room for; a group of characters that would not fit is left unread. */
  readonly maxLength: number;
}

// A text of whole groups alone, which is most of them, and which Node reads the same and many times faster
const WHOLE_GROUPS = {
  [Alphabet.BASE64]: /^[\w+/]*={0,2}$/u,
  [Alphabet.BASE64_URL]: /^[\w-]*={0,2}$/u
} as const satisfies Record<Alphabet, RegExp>;
const UNDERSCORE = "_";

function wholeGroups({ text, alphabet, lastChunk, maxLength }: Base64Input) {
  const isPadded = text.endsWith(PADDING);
  const isChecked = lastChunk === LastChunk.STRICT && isPadded;
  const isForeign = alphabet === Alphabet.BASE64 && text.includes(UNDERSCORE);
  const isWhole = text.length % CHUNK_CHARACTERS === 0 && WHOLE_GROUPS[alphabet].test(text);
  const isPlain = isWhole && !isChecked && !isForeign && text.length / CHUNK_CHARACTERS * CHUNK_BYTES <= maxLength;
  return isPlain ? {
    read: text.length,
    bytes: Buffer.from(text, alphabet)
  } satisfies Decoded : undefined;
}

/** Decodes base64, ASCII whitespace skipped. An error comes with the bytes before it. */
export function decodeBase64(input: Base64Input) {
  const decoded: Decoded = wholeGroups(input) ?? new Base64Reader(input).run(input.maxLength);
  return decoded;
}

/** Decodes pairs of hexadecimal digits. An error comes with the bytes before it. */
export function decodeHex({ text, maxLength }: {
  readonly text: string;
  readonly maxLength: number;
}) {
  const isUneven = text.length % HEXITS_PER_BYTE !== 0;
  const count = isUneven ? 0 : Math.min(maxLength, text.length / HEXITS_PER_BYTE);
  const digits = text.slice(0, count * HEXITS_PER_BYTE);
  const iWrong = digits.search(NOT_HEXIT);
  const bytes = Buffer.from(iWrong < 0 ? digits : digits.slice(0, iWrong - iWrong % HEXITS_PER_BYTE), "hex");
  const isStopped = isUneven || iWrong >= 0;
  const decoded: Decoded = {
    read: bytes.length * HEXITS_PER_BYTE,
    bytes,
    ...isStopped && {
      error: new SyntaxError("the text is not made of pairs of hexadecimal digits")
    }
  };
  return decoded;
}
