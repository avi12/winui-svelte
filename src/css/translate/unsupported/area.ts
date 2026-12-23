/** Properties no group handles, with the one reason they share. */
export interface UnsupportedProperties {
  readonly names: readonly string[];
  readonly reason: string;
}

/**
 * Values that properties refuse, with the reason: a keyword (`fit-content`), a
 * function's name with its parenthesis (`shape(`) or a unit's sign. `*` among
 * the properties is every property.
 */
export interface UnsupportedValues {
  readonly properties: readonly string[];
  readonly values: readonly string[];
  readonly reason: string;
}

/** What one area of CSS cannot say to WinUI, and why. */
export interface UnsupportedArea {
  readonly properties: readonly UnsupportedProperties[];
  readonly values: readonly UnsupportedValues[];
}
