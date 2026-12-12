# Overview

## Using it, at a glance

Everything an app needs, in the order a new project hits it
Each point links to the section with the detail, and [API.md](https://github.com/avi12/winui-svelte/blob/main/API.md) has every
signature

- **Setup:** `pnpm add winui-svelte`, one `winuiSvelte()` plugin in
  `vite.config.ts`, and `winuiDiagnostics()` in `svelte.config.js` so scoped
  classes on components do not warn ([Quick start](getting-started.md#quick-start))
- **Components:** import them in PascalCase from `winui-svelte/components`
  (`StackPanel`, `TextBlock`, `ToggleSwitch`); every WinUI 3 control exists, so
  find yours in the [Controls](controls.md#controls) section's
  [table](https://github.com/avi12/winui-svelte/blob/main/API.md#controls-winui-sveltecomponents) and follow its
  link to the WinUI docs
- **Closed sets of values** (alignment, orientation, wrapping...) are enums from
  `winui-svelte/enums`, never string literals
- **Text** is the child of the component: `<TextBlock>Hello</TextBlock>`
- **Props** are WinUI's own property names in `lowerCamelCase`; a wrong prop or a
  wrong value type fails `svelte-check`, so run it after every change
- **Events** mirror the DOM and are all lowercase: `onclick`, `ontoggled`,
  `onselectionchanged`, never `onClick`
- **Layout and look** are CSS in the component's `<style>`, scoped by Svelte's
  own algorithm, with native units only: `px`, `deg`, `s`, `ms`, `fr`, `auto`
  and plain numbers, never `%` or `rem`; a property the styled element lacks
  (`font-size` on a `PathIcon`) is a build error at the rule, not a failure when
  the window opens ([Styling with CSS](styling.md#styling-with-css))
- **State** shared with the host goes through `winui-svelte/state`
  (`hostState`, `send`); the host and the window talk in JSON lines
  ([State](app-features.md#state), [Host integration](app-features.md#host-integration))
- **Web APIs** (`Notification`, `navigator.geolocation`, the clipboard and the
  rest) are the browser's own, backed by Windows; call them as on the web
  ([Web APIs](app-features.md#web-apis))
- **Overlays:** `sizeToContent` and `anchor` on `<Window>` size a window to its
  content with one corner pinned (a bottom-right pill grows upward),
  `isActivatable` can change while the window is open, and `handle.dock()`
  puts a window against a corner of the active display's work area,
  `handle.cover()` puts it over a whole display or a region of one; the window's
  own `outerWidth`, `screenX`, `resizeTo` and `moveBy` are on `handle.geometry`
  ([API.md](https://github.com/avi12/winui-svelte/blob/main/API.md))
- **Window place:** `stateKey` on `<Window>` saves its bounds, maximized state
  and presentation under that name and restores them on the next run, inside
  the nearest display so a disconnected monitor never strands it
  ([API.md](https://github.com/avi12/winui-svelte/blob/main/API.md))
- **Errors** thrown in an event handler or a prop are caught on the UI thread,
  written to stderr with their stack and handed to `runWindow({ onerror })`;
  the app goes on ([API.md](https://github.com/avi12/winui-svelte/blob/main/API.md))
- **Shipping:** `buildApp` from `winui-svelte/vite` builds one file per entry
  that plain Node runs; minify is off unless you pass `isMinified: true`, and
  stays off for an app that draws with Win2D ([Production build](getting-started.md#production-build));
  a tray app starts hidden with `<Window isHidden>`, which never shows the window
- **Testing:** run a window test on a hidden desktop where you can; never inject
  real mouse or keyboard input
- **Not a browser:** there is no DOM, no `document`, no `%` layout; anything in
  [Limitations](limitations.md#limitations) is a known gap, so check it before working around
  an error


## Why

When you make a C# app that uses WinUI 3, every little change to the code or UI requires recompilation and relaunch, which really disrupts the flow in my opinion

Then I stumbled upon [node-winui](https://github.com/microsoft/winappCli/blob/main/samples/node-winui) and I thought that it would be cool to use the power of Svelte's ergonomics and ease of use as well as Vite's HMR to dynamically update the UI, and the result is this npm module

```svelte
<script lang="ts">
  import { StackPanel, TextBlock, ToggleSwitch } from "winui-svelte/components";

  let isOn = $state(true);
</script>

<StackPanel class="page">
  <TextBlock class="title">Hello from WinUI</TextBlock>
  <ToggleSwitch bind:isOn header="Lights" />
</StackPanel>

<style>
  .page {
    gap: 12px;
    padding: 24px;
  }

  .title {
    font-size: 24px;
  }
</style>
```

Layout and look are CSS: `padding`, `gap` (WinUI's `Spacing`), `margin`,
`font-size` and the rest go in the `<style>` block; the components keep the
matching props (`padding`, `spacing`, `fontSize`) for values that change at run time

- **Every WinUI 3 control, and the value objects they take** (brushes,
  transforms, animations, layouts...: 295 components in the table) are
  generated from WinUI's own metadata, with typed props, typed events and
  `bind:`-able properties
  The package follows WinUI instead of a hand-picked
  subset; lists (`ListView`, `GridView`...) are generated too
- **Svelte's own compiler and runtime**, a published release (the package
  draws into a small DOM it provides)
  Runes, context, `{#if}`, `{#each}`, snippets, `svelte/reactivity` and stores
  work as they do on the web
- **Hot reload** while you develop: save a `.svelte` file and the open window
  changes in place
- **Framework-agnostic.** The window runs in a Node process (with a worker for
  WinUI's UI thread) that something else starts: a Tauri core, an Electron
  main process, or you from a terminal
  The host and the window talk in JSON
  lines (or a `MessagePort` in-process)
- **Windows only.** Windows 10 version 1809 (build 17763) and Windows 11, on
  the Windows App SDK (WinUI 3) through
  [dynwinrt](https://github.com/microsoft/dynwinrt)

Built for [Edge+](https://github.com/avi12/edge-plus), whose settings panel is
written with it

> **Status: pre-release.** What is described here is what the repository's
> tests and the [hello example](https://github.com/avi12/winui-svelte/tree/main/examples/hello) run
