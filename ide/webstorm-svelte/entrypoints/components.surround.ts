import { libraryComponentsOf } from "winui-svelte-ide/editing/library-components.ts";
import { isWinuiFile } from "winui-svelte-ide/editing/winui-project.ts";
import { defineSurround } from "intellij-svelte/entrypoints";

export const surround = defineSurround({
  filePatterns: ["*.svelte"],
  languages: ["SvelteHTML"],
  async components({ path }) {
    const isWinui = await isWinuiFile(path);
    if (!isWinui) {
      return [];
    }

    const names = await libraryComponentsOf(path);
    return names.map(name => ({
       name,
       import: {
       from: "winui-svelte/components" 
    } 
    }));
  }
});
