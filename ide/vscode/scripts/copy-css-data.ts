import { copyFileSync } from "node:fs";
import path from "node:path";

// The one CSS data file of the library (made by `gen:css-data`) ships as assets/vscode-css-data.json, which
// contributes.css.customData names, so `.css` completes -winui-based-on and its values with no user setting.
const SOURCE = path.join(
  import.meta.dirname,
  "..",
  "..",
  "..",
  "src",
  "css",
  "validate",
  "vscode-css-data.json",
);
const TARGET = path.join(import.meta.dirname, "..", "assets", "vscode-css-data.json");

copyFileSync(SOURCE, TARGET);
