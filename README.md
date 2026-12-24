# winui-svelte

<img src="https://raw.githubusercontent.com/avi12/winui-svelte/main/ide/icon.svg" alt="The winui-svelte logo" width="96" height="96">

[![npm](https://img.shields.io/npm/v/winui-svelte?logo=npm)](https://www.npmjs.com/package/winui-svelte)
[![CI](https://img.shields.io/github/actions/workflow/status/avi12/winui-svelte/ci.yml?branch=main&logo=github&label=CI)](https://github.com/avi12/winui-svelte/actions/workflows/ci.yml)
[![license](https://img.shields.io/github/license/avi12/winui-svelte)](LICENSE)

WinUI 3 controls as Svelte components: native Windows apps written in Svelte,
the way React Native writes native apps in React
Every control is WinUI's own,
so the app looks and behaves like Windows: light and dark follow Windows, the
controls animate and are accessible as WinUI makes them, and acrylic is a real
backdrop
No browser engine is involved; there is no DOM


## Install

```sh
# pnpm
pnpm add winui-svelte

# npm
npm install winui-svelte

# bun
bun add winui-svelte
```

The WinUI bindings, the Windows App SDK bootstrapper and the Vite plugin come
with it
No Rust, .NET SDK or Visual Studio is needed to develop or build an app: the
native parts ship prebuilt for Windows x64 and arm64
The package installs with any of the three; an app runs on Bun 1.4.5 or newer
(`bun main.ts`) or on Node 24 or newer (`node main.ts`), as the
[Requirements](#requirements) say

## Features

- Every WinUI 3 control as a Svelte component, with its own props and events
- CSS in a `<style>` block, translated to what WinUI can say, with a clear error for what it cannot
- Light and dark follow Windows; acrylic and mica are real backdrops
- Windows, tray icons, notifications, hotkeys, taskbar and jump lists from code
- Following the app in front and giving the foreground back to it (`winui-svelte/window/foreground`)
- The messages posted to a window, and the properties the shell reads from one (`winui-svelte/window/message-hooks`, `winui-svelte/window/properties`)
- Secrets sealed for the user or the machine with Windows DPAPI (`winui-svelte/security`: `protectData`, `unprotectData`)
- Microphone and speakers as PCM streams on one audio graph, with echo cancellation; camera stills through `ImageCapture.takePhoto`
- Monitors captured without the picker, as live previews at each display's refresh rate (`winui-svelte/capture`, `getScreenDetails()`)
- Accessible through UI Automation, as WinUI makes each control
- Hot swap in development: a saved file updates the open window
- One file per entry for production; plain Node or Bun runs it, or an executable of the app's own (`buildApp`'s `executable`: about 100 MB, unsigned until you sign it)
- Tauri, Electron or plain Node as the host

## A whole app in one file

```svelte
<script lang="ts">
  import { StackPanel, TextBlock, ToggleSwitch } from "winui-svelte/components";

  let isOn = $state(true);
</script>

<StackPanel class="hello">
  <TextBlock class="title">Hello from WinUI</TextBlock>
  <ToggleSwitch header="Lights" bind:isOn />
  <TextBlock>
    {#if isOn}
      The lights are on
    {:else}
      The lights are off
    {/if}
  </TextBlock>
</StackPanel>

<style>
  .hello {
    gap: 12px;
    padding: 24px;
  }

  .title {
    font-size: 24px;
  }
</style>
```

## Quick start

1. Add the package and a `vite.config.ts` with the `winuiSvelte()` plugin
2. Write `App.svelte` as above
3. Run `bun main.ts` (or `node main.ts`) with a host that calls `startDev` from `winui-svelte/dev`

[Getting started](https://github.com/avi12/winui-svelte/blob/main/docs/guide/getting-started.md) has the complete files and the production build

## Examples

[examples/](https://github.com/avi12/winui-svelte/blob/main/examples/README.md) holds an app per feature; a few to start with:

- [hello](https://github.com/avi12/winui-svelte/tree/main/examples/hello): the smallest window, with hot reload
- [counter](https://github.com/avi12/winui-svelte/tree/main/examples/counter): state shared between the app and its host
- [tray](https://github.com/avi12/winui-svelte/tree/main/examples/tray): a tray icon with a menu
- [gallery](https://github.com/avi12/winui-svelte/tree/main/examples/gallery): the controls on one page
- [todo](https://github.com/avi12/winui-svelte/tree/main/examples/todo): a list app with its state

## Guide

| Guide | What it covers |
| --- | --- |
| [Overview](https://github.com/avi12/winui-svelte/blob/main/docs/guide/overview.md) | the whole package at a glance, and why it exists |
| [Getting started](https://github.com/avi12/winui-svelte/blob/main/docs/guide/getting-started.md) | requirements, Bun, the first app, the production build, entry points |
| [Editor support](https://github.com/avi12/winui-svelte/blob/main/docs/guide/editor-support.md) | VS Code, WebStorm and the web-types file |
| [Controls and forms](https://github.com/avi12/winui-svelte/blob/main/docs/guide/controls.md) | controls, forms, media, devices |
| [Styling](https://github.com/avi12/winui-svelte/blob/main/docs/guide/styling.md) | CSS, templates, transitions |
| [CSS support](https://github.com/avi12/winui-svelte/blob/main/src/css/SUPPORT.md) | every CSS feature browsers have, whether it is taken here, and why not |
| [JavaScript](https://github.com/avi12/winui-svelte/blob/main/docs/guide/javascript.md) | the latest syntax and built-ins: what each runtime has, what the package adds, what is not finished |
| [App features](https://github.com/avi12/winui-svelte/blob/main/docs/guide/app-features.md) | accessibility, state, drag and drop, web APIs, the host |
| [Size and limitations](https://github.com/avi12/winui-svelte/blob/main/docs/guide/limitations.md) | bundle sizes and the known gaps |
| [Development](https://github.com/avi12/winui-svelte/blob/main/docs/guide/development.md) | working in this repository |

[API.md](https://github.com/avi12/winui-svelte/blob/main/API.md) has every signature

## License

[Apache-2.0](https://github.com/avi12/winui-svelte/blob/main/LICENSE)
Copyright 2026 [Avi](https://avi12.com)
Copies and forks
must keep the `LICENSE` and the `NOTICE` file, which carries this credit
(Apache-2.0, section 4), so it travels with the code

The editor plugins (`ide/vscode`, `ide/webstorm-svelte` and the `ide/shared` logic they bundle) are
[GPL-3.0](https://github.com/avi12/winui-svelte/blob/main/ide/vscode/LICENSE); the package an app installs stays Apache-2.0
