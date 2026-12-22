import { readSettings, writeEntry } from "./spike-log.ts";

// What Windows runs when it opens the key's link instead of telling the
// window: the executable's host mode, so nothing but this file loads.

writeEntry({
  logFile: readSettings().logFile,
  entry: {
    kind: "link",
    link: process.argv[2] ?? ""
  }
});
