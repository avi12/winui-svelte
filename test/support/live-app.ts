/** The app `test/app/live.test.ts` writes, runs and edits: one value per kind of change. */
export const PACKAGE_JSON = "{ \"type\": \"module\", \"dependencies\": { \"live-dep\": \"1.0.0\" } }\n";

/** The dependency's module; `copy` tells one evaluation of it from another. */
export const LIVE_DEP_INDEX = "export const dependency = \"dep1\";\nexport const copy = Math.random();\n";

/**
 * A package linked from a checkout outside the app's root, as an app links
 * winui-svelte while both are developed: its own source, in TypeScript.
 */
export const LINKED_PACKAGE_FILES: Record<string, string> = {
  "package.json": "{ \"name\": \"linked-lib\", \"version\": \"1.0.0\", \"type\": \"module\", \"exports\": \"./src/index.ts\" }\n",
  "src/index.ts": "export const linked = \"linked1\";\n"
};

export const LIVE_APP_FILES: Record<string, string> = {
  "package.json": PACKAGE_JSON,
  ".env": "VITE_WORD=env1\n",
  "node_modules/live-dep/package.json": "{ \"name\": \"live-dep\", \"version\": \"1.0.0\", \"type\": \"module\", \"exports\": \"./index.js\" }\n",
  "node_modules/live-dep/index.js": LIVE_DEP_INDEX,
  "native/index.cjs": "require(\"./addon.node\");\nexports.native = \"native1\";\n",
  "native/addon.node": "",
  "vite.config.ts": `import { winuiSvelte } from "winui-svelte/vite";

export default {
  plugins: [winuiSvelte()],
  define: { __WORD__: JSON.stringify("config1") }
};
`,
  "host-options.ts": "export const host = \"host1\";\n",
  "main.ts": `import { host } from "./host-options.ts";
import { startDev } from "winui-svelte/dev";

process.exitCode = await startDev({
  root: import.meta.dirname,
  configFile: \`\${import.meta.dirname}/vite.config.ts\`,
  component: "/App.svelte",
  props: { host, entry: "entry1" },
  isNative: file => file.endsWith(".cjs"),
  window: { title: "Live", isHidden: true, isBackground: true }
});
`,
  "label.ts": "export function label() {\n  return \"ts1\";\n}\n",
  "store.svelte.ts": `export const kept = $state({ token: Math.random() });

export function rune() {
  return "rune1";
}
`,
  "theme.css": ".title {\n  font-size: 12px;\n}\n",
  "logo.svg": "<svg xmlns=\"http://www.w3.org/2000/svg\" width=\"8\" height=\"8\" />\n",
  "App.svelte": `<script lang="ts">
  import { Image, StackPanel, TextBlock } from "winui-svelte/components";
  import "./theme.css";
  import { label } from "./label.ts";
  import { kept, rune } from "./store.svelte.ts";
  import { copy, dependency } from "live-dep";
  import { linked } from "linked-lib";
  import addon from "./native/index.cjs";
  import { pathToFileURL } from "node:url";
  import path from "node:path";

  const { host, entry } = $props();
  const logo = pathToFileURL(path.join(process.cwd(), "logo.svg")).href;
  const svelte = "one";

  // Read again on a timer: a swapped plain module changes no state of its own.
  const POLL_MILLISECONDS = 200;

  function probe() {
    console.log("probe", JSON.stringify({
      token: kept.token,
      svelte,
      ts: label(),
      rune: rune(),
      env: import.meta.env.VITE_WORD,
      config: __WORD__,
      dep: dependency,
      copy,
      linked,
      native: addon.native,
      host,
      entry
    }));
  }

  $effect(() => {
    probe();
    const timer = setInterval(probe, POLL_MILLISECONDS);
    return () => clearInterval(timer);
  });
</script>

<StackPanel>
  <TextBlock class="title" text={svelte} />
  <Image source={logo} />
</StackPanel>
`
};
