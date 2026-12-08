import { uuidOf } from "#src/devices/bluetooth/bluetooth.js";
import type { BluetoothServiceUuid } from "#src/web-apis/bluetooth-usb/bluetooth/context.js";

export const FULL_MASK = 0xFF;

const BASE_UUID_SUFFIX = "-0000-1000-8000-00805f9b34fb";

const SHORT_UUID_PATTERN = /^(?:[0-9a-f]{4}|[0-9a-f]{8})$/iu;

const SHORT_UUID_DIGITS = 8;

const HEX_RADIX = 16;

/**
 * The full 128-bit form of a UUID, alias or name.
 *
 */
export function canonicalUuid(input: BluetoothServiceUuid) {
  const isNumber = typeof input === "number";
  if (isNumber) {
    const isInvalid = !Number.isInteger(input) || input < 0;
    if (isInvalid) {
      throw new TypeError(`${input} is not a valid Bluetooth UUID number`);
    }

    return `${input.toString(HEX_RADIX).padStart(SHORT_UUID_DIGITS, "0")}${BASE_UUID_SUFFIX}`;
  }

  const isShort = SHORT_UUID_PATTERN.test(input);
  if (isShort) {
    return `${input.toLowerCase().padStart(SHORT_UUID_DIGITS, "0")}${BASE_UUID_SUFFIX}`;
  }

  return uuidOf(input);
}

/** `BluetoothUUID`: the helpers that turn short numbers into full UUIDs. */
export class BluetoothUUID {
  /**
   * The full UUID of a 16-bit or 32-bit number, on the Bluetooth base UUID.
   *
   * @param alias - The number, or its hex string.
   * @returns The UUID in lowercase.
   */
  static canonicalUUID(alias: number) {
    return canonicalUuid(alias);
  }
}
