# Hot swap architecture plan

Goal: a dev loop that stays maintainable and cheap as the framework grows,
while every edit still swaps live (no window reload, no host restart)

## Rules for every change

- An edit that hot swapped before must still hot swap; each item names the
  test that proves it
- Nothing here may grow the one-Button bundle budget (121000 bytes); dev-only
  code lives under `src/vite` and never reaches an app bundle
- Bun, early returns, named enums for closed sets, no new dependency unless
  an item says so
- Agents own disjoint files, never run git; one gate agent commits and merges

## Research, with sources

| Finding | Source |
|---|---|
| Vite HMR is boundary based: `accept`, `dispose`, persistent `data`, and `invalidate()` pushes an update to the importers when a boundary cannot take it | https://vite.dev/guide/api-hmr |
| The module runner talks to the server over a pluggable transport; HMR needs `connect` and `send`; `skipFsCheck` suits a local-only channel | https://vite.dev/guide/api-environment-runtimes |
| Turbopack recomputes only what a change dirtied, skips an update whose new value equals the old, and warns that careless caching costs CPU and memory | https://nextjs.org/blog/turbopack-incremental-computation |
| Rspack keeps an in-memory cache so HMR time stays near constant as a project grows | https://rspack.rs/blog/announcing-1-0 |
| Flutter separates hot reload, hot restart and full restart, and rejects a reload that cannot apply, with the reason | https://docs.flutter.dev/tools/hot-reload |
| .NET `MetadataUpdater.ApplyUpdate` returns void and throws; a handler clears caches for every type first, then updates the UI | https://learn.microsoft.com/en-us/visualstudio/debugger/hot-reload-metadataupdatehandler |
| Compose Hot Reload exposes `reloadState`, `lastError` and an await operation for tools | https://github.com/JetBrains/compose-hot-reload |
| Tauri splits fire-and-forget events from request and response commands, and the core may drop a malformed message | https://v2.tauri.app/concept/inter-process-communication/ |
| serde borrows `&str` and `&[u8]` from an in-memory input, `Cow` needs `#[serde(borrow)]` | https://serde.rs/lifetimes.html |
| `bytes::Bytes` slices a buffer without copying | https://docs.rs/bytes/latest/bytes/ |
| typify generates Rust from JSON Schema; Specta's C# and JSON Schema exporters are still experimental, so a plain schema file is the safer source | https://github.com/oxidecomputer/typify , https://github.com/specta-rs/specta |

No source was found for golden contract tests or for the functional core and
imperative shell split; both items below are our own judgment

## Plan

| # | Item | What changes | How an edit still hot swaps live | Test |
|---|---|---|---|---|
| 1 | One contract file | `protocol/contract.json` names the live events, the launcher switches and environment names; `scripts/protocol/generate.ts` emits the TS `as const` objects, the Rust consts and the C# consts; `events.ts`, `apply.rs` and `lifecycle.rs` read the generated values | The generated names are identical, so a running window and a rebuilt dev server agree; Vite swaps the changed constants module | `bun run gen:protocol:check` fails on drift; a test asserts all three outputs list the same names |
| 2 | Result type at the swap seam | `failed-swap-guard.ts` and `runner.ts` return `SwapResult` (`applied`, `reset`, `restart`, `failed` with a reason) instead of throwing | The guard still keeps the old module live on `failed`, so a broken edit never blanks the window | `failed-swap-guard` tests assert each result kind; the existing broken-edit swap test stays green |
| 3 | Typed apply state machine | A pure reducer `nextSwapState(state, event)` over `SwapState` (`idle`, `settling`, `applying`, `applied`, `failed`) replaces the ad hoc flags in `live/server.ts` | Same events, same order; only the bookkeeping moves | Table test of every transition, including an edit during `applying` |
| 4 | Restart reasons as an enum | `SwapRestartReason` (`native-addon`, `dependency`, `host-schema`, `winui-resource`) names what cannot swap; the dev server prints the reason and leaves the window running | Nothing restarts; the pending reason is shown until the user reloads | Unit test per reason; the dev server test checks no restart is issued |
| 5 | Content hash, not content copies | `revalidate.ts` keeps a hash of each module's normalized code and compares hashes; the full code string is no longer held twice | Same stale set (equal code is skipped, as Turbopack skips equal cells) | `revalidate` tests with equal, changed and external modules; a memory check on a 2000 module graph |
| 6 | One coalescer | `settled()` and the dotnet debounce share one `coalesce` helper that gathers the changed paths in a `Set` and flushes once per settle window | An edit burst still produces one swap; the window never sees a half applied burst | Fake timer test: ten writes in the window yield one flush with ten paths |
| 7 | Functional core, thin shell | `planSwap({ changes, graph })` is pure and returns the plan (modules, assets, dotnet, restart reasons); the watcher, sockets and window calls only execute it | The plan lists the same actions the code takes today | Table tests of `planSwap` with no window; a live test still swaps a style, a component and an image |
| 8 | Lazy dev modules | `dotnet-rebuild` and the revalidation code load by dynamic `import` on first use | A project with no C# never loads the rebuild code; first use adds one import | Test that the module is not imported until a `.cs` change arrives |
| 9 | Observable reload state | The dev server exposes `reloadState`, `lastError` and `awaitSwap()` on its handle, for tests and the editors | Read only; nothing changes about applying | Replace the sleeps in the live tests with `awaitSwap()` |
| 10 | C# two phase apply | The host's rebuilt assembly hook clears caches for all libraries first, then updates the UI, as `MetadataUpdateHandler` does | The window keeps running; a failed first phase leaves the old assembly in use | .NET test: a handler throwing in phase one leaves phase two unrun and state intact |
| 11 | Borrowing in the launcher | `ApplyRequest::parse` and the lifecycle argument paths take `&[String]` and `&str` and clone only at the process boundary; no behavior change | The launcher does not take part in a dev swap; this only trims allocations | Existing launcher tests plus a test that parse does not clone its input; `clippy --all-targets -D warnings` |
| 12 | Golden contract tests | `test/golden/*.json` fixtures of every wire message are read by a TS test, a Rust test and a .NET test and must round trip unchanged | Guards the shapes a running window and a fresh server exchange | The three tests; a changed shape fails all three until the contract changes |

## Order and ownership

1. Items 1 and 12 first, since the others read the generated names
2. Items 2, 3, 4 and 7 (TypeScript, `src/vite/dev`), one agent
3. Items 5, 6, 8 and 9 (TypeScript, `src/vite/dev/live`), one agent
4. Items 10 and 11 (C# host, Rust launcher), one agent
5. Gate agent: runs lint, tests and the bundle budget, commits one logical
   change at a time and merges with `--no-ff`; no push

## Out of scope

- Persistent on disk caches (Turbopack's own warning about cost applies)
- Replacing Vite's transport; the plan keeps its module runner
