/** The member prefixes of the documentation file. */
export const MemberDocKind = {
  TYPE: "T",
  PROPERTY: "P",
  EVENT: "E",
  METHOD: "M"
} as const;

/** One of the values of `MemberDocKind`. */
type MemberDocKind = (typeof MemberDocKind)[keyof typeof MemberDocKind];
