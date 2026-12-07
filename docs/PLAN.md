# Plan: structure, then parity gaps

Temporary; deleted when the work lands

## Rules for every agent

- Follow `CLAUDE.md`; never weaken a lint rule or a test, no suppressions
- One shared checkout: no worktrees, no branches, no copies
- No git writes at all unless your brief says you are the gate agent
- Edit only what your brief names; an error in a file you do not own is
  another agent's unfinished work
- Public subpath exports, export names and behaviour stay the same; a move
  updates the `package.json` export target, never its key
- Never hand-edit `src/components/generated`
- `ide/webstorm-svelte` and the `.gitignore`, `package.json` test script,
  lockfile and workspace changes that serve it are someone else's uncommitted
  work: keep them out of every commit
- No visible or focus-stealing windows; never kill a process you did not start
- Token efficiency: grep and line ranges, filtered output, batched calls,
  scripted mechanical edits, targeted tests while iterating, no narration
- Reuse scripts from `~/.claude/scratch-library/INDEX.md`; delete your build
  output when done

## Structure waves

| Wave | Work | Done when |
|---|---|---|
| R1 | Group directories with more than 10 files by concern (TypeScript, Svelte) | `pnpm check`, `pnpm test`, `pnpm lint` pass |
| R1 | Group, split and enum-ify the Kotlin plugin | `pnpm check:webstorm-plugin` passes |
| R2 | Split files over about 400 lines by concern, and move closed sets of strings and numbers to `as const` enums or named constants, three areas at a time | same gates |

Files that are one data table (glyphs, fixtures, named colours) stay whole

## Gap waves

| Id | Gap | Author writes | Implementation | How an edit applies |
|---|---|---|---|---|
| G1a | `ItemsView` has no `selectedKey` | `<ItemsView bind:selectedKey>` | hand-written item hosts | component swap |
| G1b | `AccessKey` events on text elements | `onaccesskeyinvoked` | codegen table | component swap |
| G1c | MRT Core `.pri` strings not wired | `winui-svelte/i18n` loads a `.pri` | `src/i18n` | module swap |
| G1d | Handle leak of the libuv wake | nothing | see `HANDOFF-libuv-wake-leak.md` | pending: native |
| G2a | Built-in AI has no chat history | `initialPrompts`, `append` | `built-in-ai` | module swap |
| G2b | No AI imaging | opt-in subpath | bindings table plus module | module swap, bindings pending |
| G2c | Ink has no eraser or save format | `ink` options and `toBlob` | `src/input` | module swap |
| G2d | Background `run` gets only the name | trigger details argument | `app/com-server` | module swap, server pending |
| G3a | No self-contained runtime | `vite` build option | bootstrap and build | pending: packaging |
| G3b | No print dialog | `window.print()` | spike first, may say no | module swap |

Platform limits, documented and not built: XAML Islands inside another host,
custom automation peers, arbitrary native callbacks, raw Direct3D, custom
panels outside C#

## After the waves

1. Upgrade dependencies, one commit each, all gates green; the Windows App
   SDK 2.2 to 2.7 move is part of it
1. Update `API.md` and the stale `README.md` limitations
1. Live verification in an app this session starts
1. Update consumers where needed: any-stt, edge-plus, gemini-live-windows, the
   cyberpunk companion
1. Merge into `main` with `--no-ff`; no push, no release
