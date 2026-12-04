import { formatBitsOfLevel } from "./qr-tables.ts";

const FORMAT_GENERATOR = 0x537;
const FORMAT_MASK = 0x5412;
const FORMAT_CHECK_BITS = 10;
const FORMAT_BIT_COUNT = 15;
const MASK_BITS = 3;

/** What a symbol's format information says. */
export interface QrFormat {
  /** An `ErrorCorrectionLevel` value. */
  readonly level: number;
  /** The data mask pattern, 0 to 7. */
  readonly mask: number;
}

/** The 15 format bits for a level and mask: BCH(15,5) check bits, then the fixed XOR mask. */
export function encodeFormatBits({ level, mask }: QrFormat) {
  const data = (formatBitsOfLevel(level) << MASK_BITS) | mask;
  let remainder = data << FORMAT_CHECK_BITS;
  for (let bit = FORMAT_BIT_COUNT - 1; bit >= FORMAT_CHECK_BITS; bit--) {
    const isSet = ((remainder >> bit) & 1) === 1;
    if (isSet) {
      remainder ^= FORMAT_GENERATOR << (bit - FORMAT_CHECK_BITS);
    }
  }
  return ((data << FORMAT_CHECK_BITS) | remainder) ^ FORMAT_MASK;
}
