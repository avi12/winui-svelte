# State

Svelte's own state tools work unchanged in a WinUI window; this folder adds
only what Svelte cannot know: state that lives in the host

## Scheduling: nothing to do

App code never calls `flushSync`
`runWindow` takes WinUI's messages one at a time (the message pump, see
Timers and I/O in API.md); WinUI calls back into JS with no script under it,
Node drains microtasks when each callback returns, and Svelte's
`queueMicrotask` flush runs
Proven for a control event, a dispatcher timer and
a host message by `examples/scheduling/run.ps1`
A host message arrives on its port as any `MessagePort` event does, since the
thread's libuv turns between WinUI's messages (`createMessagePortTransport` uses
the port's events)

## Svelte's tools here

| Tool | Use | Exercised by |
|---|---|---|
| a class with `$state`/`$derived` in a `.svelte.ts` | window-only state shared by components | `examples/counter/tallies.svelte.ts`, `svelte-state.test.ts` |
| `SvelteMap` / `SvelteSet` | reactive collections, one signal per key | the same class (`buttonsUsed`), `svelte-state.test.ts` |
| context (`setContext`/`getContext`) | the channel and host state for a subtree | `examples/counter/App.svelte` and `HostButtons.svelte` |
| stores | a store from a library, read with `$store` in markup and script or with `fromStore(store).current` | `examples/stores`, `test/app/stores.test.ts`, `svelte-state.test.ts` |

No store of our own is added: a `$state` object in a `.svelte.ts` is the store

## Host state

State the host owns (Rust, Electron, Node) is one reactive object in the window

```ts
const channel = createHostChannel({ transport: createMessagePortTransport({ port }) });
const view = hostState<View>({ channel, name: "view" });   // View: the app's own type
view.current?.cards[0].title;                    // reactive, undefined before the snapshot
await view.ready;                                // the first snapshot has arrived
await channel.send({ kind: "toggle" });         // resolves when the host did it, rejects with HostError
```

`State` and the channel's `Action` (`createHostChannel<Action>`) are the app's
types (Edge+ generates them from Rust); `State` may be an `interface`
The channel checks that a value is JSON and trusts the host for its shape

The window runs on a worker, whose `process.stdin` and `process.stdout` are not
the process's pipes, so a host that speaks stdio (a Tauri sidecar) reads them on
its main thread (`createStdioTransport()`, after `reserveStdout()`) and relays each
value over a `MessageChannel` to the window's `createMessagePortTransport`;
`examples/sidecar/main.ts` is that relay

The channel is built on `messaging/` (typed messages after
@webext-core/messaging): `StateProtocol` is its ProtocolMap, keyed by
`MessageType`, and `channel.messaging` is the link itself
A host's own message
types are further handlers on it, with the app's protocol as the second type
parameter:

```ts
const channel = createHostChannel<Action, NoticeProtocol>({ transport });
channel.messaging.onMessage(NoticeType.notice, message => show(message.data.text));
await channel.messaging.sendMessage(NoticeType.place, 2);
```

### Wire protocol

One JSON value per message, ordered, on any transport (`transports/`)
On
stdio it is one line each, and stdout carries nothing else: call
`reserveStdout()` first so `console.log` goes to stderr

Every message is a request frame and is answered by a response frame
(`messaging/`):

```
request   {id, type, data, timestamp}
response  {id, response}  or  {id, error}
```

| Direction | `type` | `data` | answered with |
|---|---|---|---|
| host to window | `snapshot` | `{name, value}` the whole value; a later one is merged in place | `null` |
| host to window | `patch` | `{name, ops}` applied in place, in order | `null` |
| window to host | `action` | the action | `null`, or `error` text when the host could not |

A host written in JavaScript uses `defineMessaging<StateProtocol>({ transport })`
from `winui-svelte/messaging` and registers `onMessage(MessageType.action, ...)`
(a thrown error is the refusal); a Rust host reads and writes the frames
Ids are the sender's own counter, and a response carries the id of its request

Patch operations (paths are arrays of keys and indices; an empty path is the
root):

- `{op:"set", path, value}` sets a key or index (an index equal to the length
  appends)
- `{op:"remove", path}` deletes a key or removes an array element
- `{op:"splice", path, start, deleteCount, items}` changes a range of an array

A patch is applied property by property to the existing reactive object, so a
binding re-runs only when what it read changed
Send the patches of a change
before the action's answer: when `send` resolves, the state already shows the result
`diff({ previous, next })` makes the operations for a JavaScript host; a Rust host
sends the same shapes
A malformed message, a patch before its snapshot, a path
that does not exist or a `type` nobody handles is reported to `onError` (stderr
by default) and answered with an error; the remedy is a new snapshot
When the
link closes, waiting and later `send`s reject with `HostClosedError`

### When the host goes away

`channel.onClosed(listener)` (and the `onClosed` option of `createHostChannel`)
tell the window process the link closed
A window process that has nothing to show without its host ends with it:

```ts
runWindow({
  onStart() {
    exitWhenHostEnds({ link: channel, hostProcessId: Number(process.env["HOST_PID"]) })
  }
})
```

`exitWhenHostEnds` (`winui-svelte/window`) ends the application when the link
closes, or when the host process is gone, which also covers a host that died
while a child still held the pipe open
A host that relays stdio to the window may call `process.exit` when the
core's pipes close: `initWindowsAppSdk` makes that safe by asking the window to
quit first (otherwise WinUI's thread is still delivering callbacks into a
closing Node environment, and the process can end with 0xC000027B)
A message the app does not need answered goes with `channel.messaging.notify`,
which neither rejects nor reports when the link is closed or closes first,
where an unawaited `sendMessage` would end the process with an unhandled
`MessagingClosedError`

## Running

```
bun run test
```

The state tests run with the rest of the package's (`src/state/**/*.test.ts`);
`bun run check` type-checks them
