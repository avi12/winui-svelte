import { defineBackground, definePart } from "winui-svelte/entrypoints";

const greeting = definePart({
  name: "greeting",
  start() {
    process.stdout.write("started\n");
  }
});

export default defineBackground({ parts: [greeting] });
