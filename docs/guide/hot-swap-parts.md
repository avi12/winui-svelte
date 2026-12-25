# Hot swap parts

How an app keeps running while its background code changes under `winui dev`
`definePart`, `runParts` and `defineBackground({ parts })` come from `winui-svelte/entrypoints`

## The idea

A hot swap replaces functions, and cannot replace a frame that is already on
the stack
Whatever your background builds once at start (a database handle, a pipe
server, a tray, a timer) lives in such a frame, so an edit would never reach it

A part is that work with a name, a `start` and a `stop`
After a save, only the parts whose own wiring changed stop and start again,
together with the parts that use them; every other part keeps running

```ts
import { defineBackground, definePart } from "winui-svelte/entrypoints";

const storage = definePart({
  name: "storage",
  start: ({ previous }) => openDatabase({ reuse: previous }),
  stop: database => database.close()
});

const tray = definePart({
  name: "tray",
  uses: ["storage"],
  start: ({ uses }) => startTray(uses.storage),
  stop: handle => handle.dispose()
});

export default defineBackground({ parts: [storage, tray] });
```

`runParts({ name, parts: () => parts })` is the same call without
`defineBackground`; its `parts` function is read again at every sync, so it
should return the module's current list

## What restarts

| You edit | What happens |
|---|---|
| A function the parts call, or a closure inside `start` | Swaps in place; no part restarts |
| The statements of `start` or `stop` | That part and every part that uses it, in reverse order down and in order up |
| `uses` or `rerun` of a part | The same |
| An import, or a part next to it | Nothing; a new part starts |
| A part removed from the list | It stops |
| `main` of `defineBackground` | Nothing, and the swap report says `main` changed and was not run again |

The wiring signature that decides this is the text of `start` and `stop`, plus
`uses` and `rerun`
The names the hot swap makes up (`__vite_ssr_import_0__`, `__winuiScope1`,
`__winuiCopy1` and the `site` of a closure) are taken out first, so adding an
import or a sibling part above a part does not count as an edit of it

What the signature cannot see is a change in a function the part calls
that is on purpose, since such a function swaps with no restart

## State between runs

`stop(value)` may return the state the next `start` should take; `start`
receives it as `previous`, and `previous` is `undefined` at the first start
An older version of the code made that state, so check its shape before you use
it

## Asked parts

Mark a part `rerun: PartRerun.ASKED` when running it again changes real data or
claims something outside the process: a database migration, a single-instance
claim, install or update steps, sending messages

```ts
const migrations = definePart({
  name: "migrations",
  rerun: PartRerun.ASKED,
  start: () => migrate()
});
```

An asked part starts with the app, like any other
After that, nothing runs it again by itself: not a save, not a package rebuild,
not a replacement of the dev server or the runner
If you edit it, or add one while the app runs, the dev log names it as pending;
`winui part <name>` runs it once and then restarts the parts that use it
Make the migration safe at a normal start as well: record each applied step in
the database inside the same transaction, and add a step instead of editing an
applied one

## The contract

1. An entry file has no top-level side effects: it declares parts and calls
   `runParts`, or default-exports `defineBackground({ parts })`
2. Everything built once at start is a part with a unique name
3. `start({ uses, previous, args, isDev })` builds and returns the value; it
   works when `previous` is `undefined`
4. `stop(value)` undoes everything `start` did (timers, listeners, handles,
   pipes, native registrations), waits until it is released, and may return the
   state for the next start
5. A part reads another part only through `uses`, never through a module
   variable, so a restarted part reaches its dependents
6. Logic belongs in functions the parts call; those swap with no restart
7. Anything that changes real data or claims something outside the process is
   an asked part
8. Threads and processes start through `spawnWorker`, `spawnEntryProcess` or
   `loadThreadModule`, never `new Worker` or `spawn`

A part must start after the parts it uses: list them in that order, and name
only earlier parts in `uses`
A list that breaks this is refused whole, and the running parts stay as they are

## When a part fails

A `start` that throws leaves that part down and its dependents with it; the
error goes to the dev log, and the next save starts every part that is down
A `stop` that throws is logged, and the part is dropped anyway
Saves are applied one at a time

## In a build

`runParts` starts the parts in order and nothing else; the sync code sits
behind `__WINUI_DEV__` and a production bundle holds none of it
