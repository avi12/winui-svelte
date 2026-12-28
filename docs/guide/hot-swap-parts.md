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
import { defineBackground, definePart, type PartStartContext } from "winui-svelte/entrypoints";
import { type Database, openDatabase } from "../storage.ts";
import { startTray } from "../tray.ts";

const storage = definePart({
  name: "storage",
  start: () => openDatabase(),
  stop: database => database.close()
});

const tray = definePart({
  name: "tray",
  uses: ["storage"],
  start: ({ uses }: PartStartContext<{ storage: Database }>) => startTray(uses.storage),
  stop: handle => handle.dispose()
});

export default defineBackground({ parts: [storage, tray] });
```

`stop` receives what `start` returned (a promise is awaited first), with its
type; write `start` above `stop` for that
The values in `uses` are `unknown` until `PartStartContext` names their types,
as above

`runParts({ name, parts: () => parts })` is the same call without
`defineBackground`; its `parts` function is read again at every sync, so it
should return the module's current list

## What restarts

| You edit | What happens |
|---|---|
| A function the parts call, or a closure inside `start` | Swaps in place, also under the timer or listener that holds it; no part restarts |
| A `const` of the module | Closures read the new value; a `start` that read it is not run again |
| The statements of `start` or `stop`, a comment among them included | That part and every part that uses it, in reverse order down and in order up |
| `uses`, `rerun` or `follows` of a part | The same |
| The module that declares a function `follows` names | The same, though the part's own text is the same |
| The module a part is declared in | That part, even when `start` reads the same |
| An import, or a part next to it | Nothing; a new part starts |
| A part removed from the list | It stops |
| `main` of `defineBackground` | Nothing, and the swap report says `main` changed and was not run again |

The wiring signature that decides this is the text of `start`, `stop` and
`follows`, plus `uses` and `rerun`
The numbers in the names the hot swap makes up (`__vite_ssr_import_0__`,
`__winuiScope1`, `__winuiCopy1`) and the `site` of a closure do not count, so
adding an import or a sibling part above a part is no edit of it

## Parts declared in other modules

A list written as an array (`parts: [storage, tray]`) holds the objects the
entry file made, and a save of `parts/window.ts` does not evaluate the entry
again, so the array keeps the old part
Give `parts` as a function and it is read again at every swap, through the
live bindings of the imports

```ts
import { storage } from "./parts/storage.ts";
import { tray } from "./parts/tray.ts";

export default defineBackground({ parts: () => [storage, tray] });
```

A save of the module that declares a part restarts that part
A new top-level statement in a module a part only calls is swapped in, and
nothing runs it: when a swap restarts no part, the dev log says so and names
the parts; save the part's own file, or start the app again

What the signature cannot see:

- A change in a function the part calls, on purpose, since such a function
  swaps with no restart
- One import traded for another of the same exported name, for example two
  default exports: `start: () => openOld()` that becomes
  `start: () => openNew()`; give the two functions names of their own and export
  them by name, or change anything else in `start` along with it

## State between runs

`stop(value)` may return the state the next `start` should take; `start`
receives it as `previous`, and `previous` is `undefined` at the first start
An older version of the code made that state, so check its shape before you use
it
A `start` that throws has not used it up: the next one receives it again

```ts
const counter = definePart({
  name: "counter",
  start: ({ previous }) => ({ count: typeof previous === "number" ? previous : 0 }),
  stop: ({ count }) => count
});
```

## Why a part stops

`stop(value, { reason })` is told why:

| `reason` | When | What `stop` may do |
| --- | --- | --- |
| `"restart"` | A save or `winui part` stops the part to start it again | Hand a live child (a process, a socket) over through the returned state |
| `"removed"` | A save took the part out of the list | Release everything: nothing starts it again |
| `"quit"` | The app quits: a window closed, Ctrl+C or a termination signal, the dev run ended | Release everything |

On `"quit"` every part stops, last started first, and a `stop` that takes longer
than five seconds is left and reported, so a stuck part never keeps the app open
This holds under `winui dev` and in a build
The window of an app that quits by closing it ends the application first;
an app that also wants its parts stopped there calls `quitParts()` from
`winui-svelte/entrypoints`

```ts
const server = definePart({
  name: "server",
  start: ({ previous }) => reuseOrSpawn(previous),
  stop: (child, { reason }) => (reason === "restart" ? child : child.kill())
});
```

## Parts that call other modules

A part restarts when a module it only calls changes, if it says so with
`follows`: a function of the app that the part calls from another module

```ts
import { migrate } from "./database.ts";

const migrations = definePart({
  name: "migrations",
  follows: () => [migrate],
  start: () => migrate(folder)
});
```

When a save evaluates the module that declares one of those functions again
(a step appended to the `MIGRATIONS` that `migrate` reads), the part restarts,
or goes pending when it is asked, and so do the parts that use it
Name the functions themselves, as imported: `follows` is read at every save,
and a function that is not the one the part started with counts as changed
Without `follows` the dev log says that no part restarted when only such a
module changed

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
run it with `winui part <name>`, which stops it when it runs, starts it with
what its `stop` returned and restarts the parts that use it
`winui part <name>` runs any part, pending or not, and says when it was not
pending
`winui part` with no name lists every part with what is pending
The parts that use it keep running with the value it had until then;
a pending part also runs at the next start of the app, before the parts that use it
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

A `start` that throws is logged, and the part runs the last definition that
worked again, with the parts that use it; the next save tries the new one
(the first start of a part has no earlier definition, so it stays down until a
save starts it)
A `stop` that throws is logged, and the part starts again anyway, with no
`previous`
Saves are applied one at a time

## In a build

`runParts` starts the parts in order and nothing else; the sync code sits
behind `__WINUI_DEV__` and a production bundle holds none of it
