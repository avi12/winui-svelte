// The classes a `:has()` that asks for a state is rewritten to: written by the
// build (relational), read by the window's runtime. Each ends in the number of
// its selector within the component.

/** The prefix of each class of a stateful `:has()`. */
export const HasMarker = {
  /** What every one of them starts with. */
  ANY: "wsh-",
  /** The class the rule selects, on its element while a descendant is in the state. */
  ON: "wsh-on-",
  /** Marks the element the rule styles. */
  OWNER: "wsh-owner-",
  /** Marks a descendant whose state counts: followed by the state, a hyphen and the number. */
  SOURCE: "wsh-source-"
} as const;
