import path from "node:path";

/** The module the scenarios save, as an app's own file. */
export const LABEL_FILE = "label.ts";

/** The entrypoint `winui dev` runs. */
export const BACKGROUND_FILE = path.join("entrypoints", "background.ts");

/** `LABEL_FILE` with a function that returns `label`. */
export function labelModule(label: string) {
  return `export function label() {\n  return "${label}";\n}\n`;
}
