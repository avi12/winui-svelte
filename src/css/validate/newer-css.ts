// CSS that the build takes and the editors' own CSS checker does not know yet,
// so a stylesheet that is right shows no warning. A name goes from here once
// the checker (vscode-css-languageservice) has it.

const CORNERS = [
  "corner",
  "corner-top-left",
  "corner-top-right",
  "corner-bottom-right",
  "corner-bottom-left",
  "corner-start-start",
  "corner-start-end",
  "corner-end-end",
  "corner-end-start",
  "corner-top",
  "corner-right",
  "corner-bottom",
  "corner-left",
  "corner-block-start",
  "corner-block-end",
  "corner-inline-start",
  "corner-inline-end"
];

/** Properties the checker does not know. */
export const NEWER_PROPERTIES = [
  ...CORNERS.map(name => ({
    name,
    description: "The radius and the shape of a corner, or of a side's two: `corner-top-left: 12px squircle`."
  })),
  {
    name: "scroll-axis-lock",
    description: "WinUI: whether a touch that scrolls one way stays on that axis. Values: auto, none."
  },
  {
    name: "window-drag",
    description: "WinUI: whether dragging the element moves the window. Values: none, move."
  }
];

/** At-rules the checker does not know. */
export const NEWER_AT_RULES = [
  {
    name: "@custom-media",
    description: "A media query with a name: `@custom-media --wide (width >= 800px)`, then `@media (--wide)`. The build writes the query in."
  },
  {
    name: "@function",
    description: "A function of your own: `@function --twice(--size) { result: calc(var(--size) * 2); }`, then `width: --twice(4px)`. The build works it out."
  }
];
