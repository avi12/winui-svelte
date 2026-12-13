import { defineDiagnostics } from "intellij-svelte/entrypoints";

import { winuiNameDiagnostics } from "#src/diagnostics/winui-name-keywords.ts";

export const diagnostics = defineDiagnostics({
  filePatterns: ["*.svelte"],
  shortName: "WinuiNameKeyword",
  displayName: "WinUI name written as a CSS value",
  description: "Flags a value written as WinUI's own name (`cursor: SizeAll`), which CSS does not know, and offers the keyword to write.",
  level: "error",
  run: ({ text }) => winuiNameDiagnostics(text)
});
