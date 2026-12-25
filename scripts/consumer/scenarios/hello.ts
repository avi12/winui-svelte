import type { ConsumerApp } from "#scripts/consumer/consumer-app.ts";
import { readFileSync } from "node:fs";
import path from "node:path";

const HELLO_FOLDER = path.join(import.meta.dirname, "..", "..", "..", "examples", "hello");
const TITLE_OPENING = "<TextBlock class=\"title\">";
/** Where a scenario adds to the example's script. */
export const SCRIPT_OPENING = "<script lang=\"ts\">";
/** The text file the probe imports. */
export const NOTE_FILE = "note.txt";
// What the title's control really holds, read back from WinUI, and the syntax and built-ins no engine and no compiler
// takes by itself: a text import, `using` in a component and what `installBuiltIns` adds
const PROBE = `
  import note from "./${NOTE_FILE}" with { type: "text" };
  import { elementRef } from "winui-svelte";
  import { installBuiltIns } from "winui-svelte/ecmascript";
  import { SettingsCard } from "winui-svelte/settings";

  installBuiltIns();
  const PROBE_MILLISECONDS = 100;
  const title = elementRef();
  const token = Math.random();
  let closed = 0;

  function latest() {
    using file = { note, [Symbol.dispose]: () => { closed += 1; } };
    return [...file.note].values().chunks(2).map(pair => pair.join("")).join("-");
  }

  $effect(() => {
    const timer = setInterval(() => console.log("title", title.current?.fontSize, title.current?.text, token, "latest", latest(), closed > 0), PROBE_MILLISECONDS);
    return () => clearInterval(timer);
  });`;

/** The text of one of the files of the guide's example. */
export function helloFile(file: string) {
  return readFileSync(path.join(HELLO_FOLDER, file), "utf8");
}

/** Writes the guide's App.svelte, which the documentation tests keep equal to the example, with the probe in it. */
export function writeHello(app: ConsumerApp) {
  app.write({
    file: NOTE_FILE,
    text: "note"
  });
  app.write({
    file: "App.svelte",
    text: helloFile("App.svelte")
  });
  app.edit({
    file: "App.svelte",
    from: SCRIPT_OPENING,
    to: `${SCRIPT_OPENING}${PROBE}`
  });
  app.edit({
    file: "App.svelte",
    from: TITLE_OPENING,
    // A component of the package with a <style> of its own beside it
    to: "<SettingsCard header=\"Card\" />\n  <TextBlock class=\"title\" {@attach title.attach}>"
  });
}
