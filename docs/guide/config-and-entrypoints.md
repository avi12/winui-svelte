# Config and entrypoints

The shape of `winui.config.ts`, the entrypoint files and the CLI
`winui-svelte/config` and `winui-svelte/entrypoints` export what this page names

## winui.config.ts

```ts
import { defineConfig } from "winui-svelte/config";

export default defineConfig({
  // identity: each field defaults to the same field of package.json
  manifest: {
    id: "AnySTT",
    name: "Any STT",
    version: "1.4.0",
    publisher: "CN=Avi",
    description: "Speech to text anywhere",
    logo: "assets/logo.png"
  },

  // per-area option groups
  window: { title: "Any STT", width: 480, height: 640 },
  build: { isMinified: false, selfContained: true },
  package: { layout: "sparse", architecture: "x64", extensions: [] },
  submit: { store: "microsoft", productId: "9N..." },

  // passthrough to Vite, merged over the plugin's own settings
  vite: { resolve: { alias: {} } },

  // lifecycle hooks, named as WXT names them
  hooks: { "build:done": ({ root, outDirectory }) => {} }
});
```

- Top level is `manifest` (identity), then one group per area (`window`, `build`, `package`, `submit`), then `vite`, then `hooks`
- `package` takes what `packageApp` takes today (`PackageAppOptions`), minus the fields `manifest` already supplies
- `build` takes what `buildApp` takes, minus `root`; `entries` names extra bundles (such as a sidecar) beside the folder layout
- An unknown key fails the config at load (the schema is strict)
- `loadConfig(root)` reads `CONFIG_FILE` (`winui.config.ts`) through Vite, so it may import packages; `isWinuiConfig` is the guard it applies

## entrypoints

One file per kind in `entrypoints/`, each with `export default`

```ts
import { defineBackground } from "winui-svelte/entrypoints";

export default defineBackground({
  main({ args, isDev }) {}
});
```

| File | Kind | Declares |
|---|---|---|
| `background.ts` | `defineBackground({ main(context) })` | The host process: starts services, owns app lifetime |
| `window.ts` | `defineWindow({ ... })` | The UI thread entry and its window options |
| `tray.svelte` or `tray.ts` | `defineTray({ ... })` | The tray icon and menu |
| `tray-menu.svelte` | a kebab suffix names a part of a kind | A secondary file of the same kind |

- The file name is the kind, and a folder with `index.ts` works too
- Imports are explicit: no auto-imports, as the house lint forbids undeclared globals
- Generated typings (`.winui/types`) teach the editor the API

## CLI

| Verb | Does |
|---|---|
| `winui init [--template <name>]` | Scaffolds an app from `templates/<name>` in this repository |
| `winui dev` | Runs the module server and hot swaps; wraps `startModuleServer` |
| `winui build` | Wraps `buildApp` with the config |
| `winui zip` | Wraps `packageApp`: writes the MSIX |
| `winui submit` | Store submission; a release step, never run without being asked |
| `winui check` | Validates the config, the entrypoints and the manifest |

## Templates

`templates/<name>/` holds a complete app: `winui.config.ts`, `entrypoints/` and `package.json`
`init` copies it and fills identity from the answers or flags
First templates: `minimal` (one window) and `tray` (a tray app)

## Migration of an app

1. Move the options of `vite.config.ts` and `scripts/build-app.ts` into `winui.config.ts`
2. Move the host wiring of `main.ts` into `entrypoints/background.ts`
3. Replace the app's `build`, `dev` and `package` scripts with the CLI verbs
