/**
 * A device property when it is a number.
 *
 * @param value - What the device property holds.
 * @returns The number, or undefined when it holds anything else.
 */
export function numberProperty(value: unknown) {
  return typeof value === "number" ? value : undefined;
}
