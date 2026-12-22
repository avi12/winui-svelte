import { guidBytes } from "#src/win32/guid-bytes.js";

// The two structures a property store takes (propsys.h, propidlbase.h), as bytes
// in the 64-bit layout.

const PROPERTY_KEY_BYTES = 20;
const OFFSET_PROPERTY_ID = 16;
const VARIANT_BYTES = 24;
const OFFSET_VARIANT_VALUE = 8;

// The kinds of value a PROPVARIANT holds that this package reads or writes (wtypes.h).
const VariantType = {
  EMPTY: 0,
  UNSIGNED: 23,
  TEXT: 31
} as const;

/** What names a property: PROPERTYKEY. */
export interface PropertyIdentifier {
  /** The GUID of the property's set, with hyphens and no braces. */
  readonly formatId: string;
  /** The property's number in the set. */
  readonly propertyId: number;
}

/** A PROPERTYKEY. */
export function propertyKeyBytes({ formatId, propertyId }: PropertyIdentifier) {
  const bytes = Buffer.alloc(PROPERTY_KEY_BYTES);
  guidBytes(formatId).copy(bytes);
  bytes.writeUInt32LE(propertyId, OFFSET_PROPERTY_ID);
  return bytes;
}

/** A PROPVARIANT with no value, which removes a property. */
export function emptyVariantBytes() {
  return Buffer.alloc(VARIANT_BYTES);
}

/** A PROPVARIANT that holds an unsigned 32-bit number (VT_UINT). */
export function numberVariantBytes(value: number) {
  const bytes = emptyVariantBytes();
  bytes.writeUInt16LE(VariantType.UNSIGNED);
  bytes.writeUInt32LE(value, OFFSET_VARIANT_VALUE);
  return bytes;
}

/** A PROPVARIANT that points to a wide string (VT_LPWSTR). */
export function textVariantBytes(address: bigint) {
  const bytes = emptyVariantBytes();
  bytes.writeUInt16LE(VariantType.TEXT);
  bytes.writeBigUInt64LE(address, OFFSET_VARIANT_VALUE);
  return bytes;
}

/** Where the text a PROPVARIANT points to is, or undefined when it holds something else. */
export function textAddressOf(variant: Buffer) {
  const isText = variant.readUInt16LE() === VariantType.TEXT;
  return isText ? variant.readBigUInt64LE(OFFSET_VARIANT_VALUE) : undefined;
}
