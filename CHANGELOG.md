# Changelog

All notable changes to `winui-svelte`, newest first
The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and the version follows [Semantic Versioning](https://semver.org)

## 0.1.1 (2026-12-15)

### Changed

- One dependency fewer: the hot-swap rewrite edits and maps its modules with a
  small built-in buffer instead of `magic-string`

## 0.1.0 (2026-12-15)

### Breaking

- The CSS engine is bundled only by an app that styles an element: the
  compiler adds `enableElementStyling()` to each component that writes `class`
  or `style`
  A `class` or `style` that reaches an element only through a spread (`{...props}`)
  from a component that never writes one now throws, naming the element
  Write `class` or `style` in that component, or call `enableElementStyling()`
  from `winui-svelte/element-styling` yourself
  See `docs/guide/styling.md`

### Added

- The `winui` command (`init`, `dev`, `build`, `zip`, `submit`, `check`), a
  `winui.config.ts` with `defineConfig` and `loadConfig`, and the entrypoints
  `defineBackground`, `defineWindow` and `defineTray`
- `winui-svelte/element-styling`, the module that installs the CSS engine
- Editor support: the VS Code extension and the WebStorm plugin are built on
  the `vscode-svelte` and `intellij-svelte` frameworks, and are released under
  GPL-3.0
  Hovers show a picture for a colour, gradient, cursor, shadow mode and theme
  resource, and each `var(--resource)` says what it stands for
- Documentation links in `web-types.json` for every tag, attribute, attached
  property and web event

### Changed

- An app with one `<Button>` bundles 83.9 KB minified, 28.1 KB gzipped (it was
  121 KB before the CSS engine became lazy)
- A dialog or a navigation view no longer pulls in the CSS engine when no
  `class` is written (about 26 KB less)
- A build resolves the `production` condition, and `__WINUI_DEV__` drops
  development-only branches from bundles

### Security

- The Vite peer range starts at 8.4.2, past the remote code execution through
  `__vite-browser-external` (CVE-2026-140097, fixed in 8.3.7); `cross-spawn` 7.1.2
  and `minimatch` 11.0.11 replace the releases with command injection and glob
  amplification flaws

### Licence

- The package stays Apache-2.0; the editor plugins are GPL-3.0
