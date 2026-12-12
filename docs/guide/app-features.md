# App features

## Accessibility and theming

The library follows the user's Windows settings with no setup
The theme is the system's (a window's `theme` is `system` unless you say `light`
or `dark`), high contrast applies WinUI's contrast themes and system colors,
and reduced motion switches off CSS transitions and animations and Svelte's
transitions
In a stylesheet the web's media queries read these settings:

```css
@media (prefers-color-scheme: dark) { .card { background-color: #202020 } }
@media (forced-colors: active) { .card { background-color: Canvas; color: CanvasText } }
@media (prefers-reduced-motion: reduce) { .spinner { animation: none } }
@media (prefers-reduced-transparency: reduce) { .panel { background-color: Canvas } }
```

and in script `mediaQuery("(prefers-reduced-motion: reduce)").matches` is a
reactive boolean, `systemSettings()` has `isDarkTheme`, `isHighContrast`,
`isAnimationEnabled`, `isTransparencyEnabled` and `textScaleFactor`, and
`installMatchMedia()` gives libraries the web's `matchMedia`
See [API.md](https://github.com/avi12/winui-svelte/blob/main/API.md) and [src/css/API.md](https://github.com/avi12/winui-svelte/blob/main/src/css/API.md) for every media
feature and what each one is answered from


## State

Svelte's own state tools work unchanged (runes, context, `SvelteMap`, stores)
`examples/stores` runs them in a real window (`test/app/stores.test.ts` drives it
and reads the controls back): `writable`, `readable`, `derived`, a custom store
and `get`, the `$store` read and `$store = value` write, a store passed as a
prop or through context, `bind:text`, `bind:value` and `bind:isOn` into a
store, a store behind `{#each}` and `{#if}`, a store unsubscribed when its
component is destroyed, `Tween`, `Spring` and the older `tweened` and `spring`
stores from `svelte/motion`, and `SvelteMap`, `SvelteSet`, `SvelteDate`,
`createSubscriber` and `MediaQuery` from `svelte/reactivity`
`src/renderer/testing/stores/stores.test.ts` checks the same store syntax in plain
Node, on the DOM shim
Two things to know: a `readable` that ticks starts its timer with
`startTimer` from `winui-svelte/window`, because Node's `setInterval` never
fires on the UI thread, and `MediaQuery` needs `installMatchMedia()` first
The package adds `winui-svelte/state`: `createHostChannel({ transport })`,
`hostState<View>({ channel, name: "view" })` and `channel.send(action)`, for state a Tauri
core, an Electron main process or a script owns
A host written in JavaScript
imports `winui-svelte/state/host` (`diff`, the transports, the message types),
which loads in plain Node
[`src/state/README.md`](https://github.com/avi12/winui-svelte/blob/main/src/state/README.md) has the
protocol and the tests


## Drag and drop, pickers and the clipboard

`winui-svelte/data-transfer` (opt-in) brings the web's data transfer to WinUI:
the drag events with a `DragEvent` and a `dataTransfer`, files as `NativeFile`
(like the web's `File`, read from the path with Node), an `accept` filter like
`<input accept>`, file and folder dialogs, the clipboard and the launcher
Raw elements take the web names after `enableDragEvents()`; components take the
`dropzone`, `draggable` and `filePicker` attachments, because a component prop
would pull this code into every app

Dragging out (`ondragstart`, `draggable({ files })`), the `drag` event, the
clipboard's HTML, files and pictures, `pickSaveFile`, `revealInExplorer` and the
share pane, with examples of the [attachments](https://github.com/avi12/winui-svelte/blob/main/API.md#attachments-dropzone-draggable-filepicker), are in
[API.md](https://github.com/avi12/winui-svelte/blob/main/API.md#data-transfer-winui-sveltedata-transfer)
Unpackaged apps cannot open the share pane (it needs a package identity) and
get no scheme handler list from the launcher; everything else on this page runs
from `node.exe`


## Web APIs

Features beyond the controls come through the web's own APIs, wired to
WinRT and Win32, so web libraries and web knowledge work unchanged:
`Notification`, `navigator.permissions`, geolocation, the clipboard, media
devices, Bluetooth and the rest of [the table of every API](https://github.com/avi12/winui-svelte/blob/main/API.md#every-api-and-its-subpath); nothing is a bespoke API
Each API is opt-in and installed by an explicit call, on the thread your
app's code runs on (the window thread); an app that imports none pays nothing

```ts
import { runWindow } from "winui-svelte/window";
import { installPermissions } from "winui-svelte/web-apis";
import { installNotification } from "winui-svelte/web-apis/notification";

await runWindow({
  webApis: [
    installPermissions,
    () => installNotification({
      identity: { displayName: "Notes", iconPath: "C:\\notes\\icon.png" },
      appUserModelId: "dev.example.notes"
    })
  ],
  onStart() {
    // Notification and navigator.permissions exist from here on
  }
});

if (await Notification.requestPermission() === "granted") {
  new Notification("Saved", { body: "note.txt", tag: "save" });
}
```

Feature detection is the browser's: `"Notification" in globalThis` is false
until installed, and an API the OS cannot back is simply not defined
Where Windows refuses (an unpackaged app without an identity, notifications
switched off), the API reports `denied` or rejects with the spec's own error
(`NotAllowedError`, `NotSupportedError`)

Every feature is one of three kinds: **web** (the spec, byte for byte), **web plus extras** (the spec, and optional lowerCamelCase members for what WinRT adds) or **as is** (no Web API exists, so the WinRT class itself, one import away)
[API.md](https://github.com/avi12/winui-svelte/blob/main/API.md#web-apis-winui-svelteweb-apis) has the kinds in full, and [the table of every API](https://github.com/avi12/winui-svelte/blob/main/API.md#every-api-and-its-subpath) its subpath, kind and the identity it needs


## Host integration

The window is a process (or a worker) that something else owns
What the host
sends and receives is the same everywhere: JSON values, one per line on stdio,
or the same objects through a `MessagePort`
State the host owns reaches the
window as one deeply reactive object, and the window answers with actions; see
[`src/state/README.md`](https://github.com/avi12/winui-svelte/blob/main/src/state/README.md) for the wire protocol, `hostState`
and `send`

[API.md](https://github.com/avi12/winui-svelte/blob/main/API.md#hosts-tauri-electron-and-node) has the Tauri, Electron and Node hosts in full (the Rust core's sidecar, `utilityProcess`, `diff()` over a `MessagePort`)
