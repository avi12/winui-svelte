import { readFileSync } from "node:fs";
import path from "node:path";
import { styleSchema } from "./ide-data.ts";
import { z } from "zod";

// The WinUI style keys with what each looks like, from scripts/css/winui-styles.g.json (which
// scripts/css/export-winui-resources.ts writes from generic.xaml): the data set's `styles`.

const STYLES_FILE = path.join(import.meta.dirname, "..", "css", "winui-styles.g.json");

/** The style keys of WinUI, in name order, each with the control it styles and how it looks. */
export function styleData() {
  return z.array(styleSchema).parse(JSON.parse(readFileSync(STYLES_FILE, "utf8")));
}
