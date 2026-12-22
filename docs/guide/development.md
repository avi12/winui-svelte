# Development

## Development

In this repository (run these at its root):

<details>
<summary>Commands</summary>

| Command | What |
| --- | --- |
| `bun run test` | the unit tests, the generator's tests, and the mount test: every component made and linked in a real WinUI window that opens off screen and never takes focus |
| `bun run test:windows` | every test that opens real windows, one file at a time, in background windows (`WINUI_SVELTE_BACKGROUND=1`) at below-normal priority; the results are under `.verify/test-windows`; it needs an ordinary desktop session |
| `bun run lint` | every check: oxlint, ESLint (Google TypeScript style), stylelint, `tsc`, `svelte-check`, the editor check, WebStorm's inspections (`bun run check:webstorm`, where WebStorm is installed), fallow, the check that the generated files are current and the tarball check; `bun run lint:summary` counts the violations per rule and folder |
| `bun run lint:fix` | the fixes oxlint and ESLint can apply themselves, then oxlint again |
| `bun run fallow:audit` | the dead-code audit of what changed since `HEAD`; the pre-commit hook runs it |
| `bun run gen:components` | regenerates the components, their metadata, the class list the bindings are generated for and the components table in API.md and the quick start in this README from WinUI's metadata (`bun run restore` first) |
| `bun run bindings` | the WinUI bindings (winapp's run, then the WebView2 step); [CONTRIBUTING.md](https://github.com/avi12/winui-svelte/blob/main/CONTRIBUTING.md) says when |
| `bun run build` | `dist/`: what is published (`bun pm pack` shows the tarball) |
| `pwsh examples/hello/run.ps1` | the hello example in a background window, checked through UI Automation (`-Edit` also checks hot reload) |

</details>

[DESIGN.md](https://github.com/avi12/winui-svelte/blob/main/DESIGN.md) is the architecture and [API.md](https://github.com/avi12/winui-svelte/blob/main/API.md) the core API
