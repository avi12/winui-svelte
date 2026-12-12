import { defineDiagnostics } from "intellij-svelte/entrypoints";

import { cssCounterpartDiagnostics } from "#src/diagnostics/css-counterpart.ts";
import { settings } from "#src/settings/settings-store.ts";

export const diagnostics = defineDiagnostics({
  filePatterns: ["*.svelte"],
  shortName: "WinuiPropCssCounterpart",
  displayName: "winui-svelte attribute with a CSS counterpart",
  description:
    "Flags a prop of a winui-svelte component that CSS can set, and moves it to the style block or a style: directive.",
  level: "information",
  run: ({ text }) =>
    cssCounterpartDiagnostics({
      text,
      destination: settings.get().destination
    })
});
