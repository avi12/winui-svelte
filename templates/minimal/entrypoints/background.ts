import { defineBackground } from "winui-svelte/entrypoints";

export default defineBackground({
  main() {
    process.stdout.write("started\n");
  }
});
