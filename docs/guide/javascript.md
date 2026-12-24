# JavaScript

An app is written in the latest finished JavaScript: every syntax and built-in
that TC39, the committee behind the language, has moved to stage 4
What the runtime or Svelte does not take yet, the package adds

## Syntax

All of it works in a component, a runes module (`.svelte.ts`) and a plain
module, in the dev server with its hot swap, in a build and in a packaged
executable, on Node.js and on Bun
Each row of the table is run through every one of those by
`scripts/javascript/syntax`; everything older than these works too

<!-- syntax: written by scripts/javascript/support/update.ts -->

| Syntax | Edition |
| --- | --- |
| import a text file | ES2027 |
| import a text file as the code runs | ES2027 |
| import a text file whose name is worked out as the code runs | ES2027 |
| export a text file from where it is | ES2027 |
| using at the top level of a module | ES2027 |
| await using at the top level of a module | ES2027 |
| using in a block, in order and through an error | ES2027 |
| await using in a block | ES2027 |
| using in the head of a loop | ES2027 |
| using in the head of a loop that counts | ES2027 |
| import JSON | ES2025 |
| import JSON as the code runs | ES2025 |
| flags for a part of a regular expression | ES2025 |
| one name for groups that cannot both match | ES2025 |

<!-- end of syntax -->

### using

`using file = open()` calls the resource's `[Symbol.dispose]()` when the block
ends, and `await using` awaits its `[Symbol.asyncDispose]()`, whichever way the
block ends
Svelte's compiler does not read either yet, so the package makes it: in the dev
server, in a build, and in `svelte-check` and the editor once
`winuiDiagnostics()` or `winuiPreprocess()` is in the Svelte config
([Editor support](https://github.com/avi12/winui-svelte/blob/main/docs/guide/editor-support.md)), which the Vite plugin does by itself

```svelte
<script lang="ts">
  let lines = $state<string[]>([]);

  async function load() {
    await using file = await openFile("notes.txt");
    lines = await file.readLines();
  }

  // For as long as the component is there
  $effect(() => {
    const watcher = watchFile("notes.txt");
    return () => watcher[Symbol.dispose]();
  });
</script>
```

- At the top level of a component's `<script>` it is an error: that block is the
  component's setup, so the resource would be gone before the window shows it
  Use an `$effect` that returns the cleanup, or write it inside the function
  that needs it
- At the top level of a module, `<script module>` and runes modules included,
  the resource is disposed when that module has run, before the modules that
  import it run
  A saved module runs again, so it opens a resource of its own and disposes it;
  nothing of the earlier one is left open
  Keep what must stay open in a `const` and close it in `import.meta.hot.dispose`
- In a build, a module that throws while it runs leaves its top-level resources
  open

### Text and JSON files

```ts
import licence from "./licence.txt" with { type: "text" };
import settings from "./settings.json" with { type: "json" };

const { default: help } = await import(`./help/${name}.md`, { with: { type: "text" } });
```

- The file is part of the build, and a saved one reaches the running window
- The path of a text import is a string or a template, so that the build can
  find the file; any other expression is an error at its place
- TypeScript goes by the file's extension: add
  `/// <reference types="winui-svelte/ecmascript/text-imports" />` to a `.d.ts`
  of the app for `.csv`, `.glsl`, `.hlsl`, `.html`, `.md`, `.sql`, `.svg`,
  `.txt`, `.xaml` and `.xml`, and declare another extension the same way
  (`declare module "*.log" { const text: string; export default text }`)
  A file TypeScript reads itself (`.ts`, `.json`) keeps the type of what it
  holds, though its text is what arrives

## Built-ins

`installBuiltIns()` of `winui-svelte/ecmascript` gives the running engine the
finished built-ins it lacks, with the names, errors and property flags of the
specification
It never replaces one the engine has, and an app that does not import it does
not carry it
Built-ins belong to a thread, so call it first in each entrypoint that uses them

```ts
// entrypoints/window.ts, and the same in entrypoints/main.ts or a worker that needs them
import { installBuiltIns } from "winui-svelte/ecmascript";

installBuiltIns();
```

It returns what it added; importing the module also brings the types of what
TypeScript 6 lacks, and the rest is in its `ESNext` library (`"target": "ESNext"`)
In the table `yes` is the engine's own, `added` is what `installBuiltIns` adds,
and everything older is in all of them

<!-- built-ins: written by scripts/javascript/support/update.ts -->

| Built-in | Edition | Node.js 24 | Node.js 26 | Bun 1.4 |
| --- | --- | --- | --- | --- |
| `Symbol.dispose`, `Symbol.asyncDispose`, `DisposableStack`, `AsyncDisposableStack`, `SuppressedError` | ES2027 | yes | yes | yes |
| `Iterator.prototype.chunks`, `Iterator.prototype.windows` | ES2027 | added | added | yes |
| `Iterator.prototype.includes` | ES2027 | added | added | yes |
| `Iterator.prototype.join` | ES2027 | added | added | yes |
| `Iterator.zip`, `Iterator.zipKeyed` | ES2027 | added | added | yes |
| `Temporal`, `Date.prototype.toTemporalInstant` | ES2027 | no | yes | yes |
| `Atomics.pause` | ES2027 | yes | yes | yes |
| `Map.prototype.getOrInsert`, `Map.prototype.getOrInsertComputed`, `WeakMap.prototype.getOrInsert`, `WeakMap.prototype.getOrInsertComputed` | ES2026 | added | yes | yes |
| `Iterator.concat` | ES2026 | added | yes | yes |
| `Uint8Array.fromBase64`, `Uint8Array.fromHex`, `Uint8Array.prototype.toBase64`, `Uint8Array.prototype.toHex`, `Uint8Array.prototype.setFromBase64`, `Uint8Array.prototype.setFromHex` | ES2026 | added | yes | yes |
| `Math.sumPrecise` | ES2026 | added | added | yes |
| `JSON.rawJSON`, `JSON.isRawJSON` | ES2026 | yes | yes | yes |
| `Error.isError` | ES2026 | yes | yes | yes |
| `Array.fromAsync` | ES2026 | yes | yes | yes |
| `RegExp.escape` | ES2025 | yes | yes | yes |
| `Float16Array`, `DataView.prototype.getFloat16`, `DataView.prototype.setFloat16`, `Math.f16round` | ES2025 | yes | yes | yes |
| `Promise.try` | ES2025 | yes | yes | yes |
| `Iterator.from`, `Iterator.prototype.map`, `Iterator.prototype.filter`, `Iterator.prototype.take`, `Iterator.prototype.drop`, `Iterator.prototype.flatMap`, `Iterator.prototype.reduce`, `Iterator.prototype.toArray`, `Iterator.prototype.forEach`, `Iterator.prototype.some`, `Iterator.prototype.every`, `Iterator.prototype.find` | ES2025 | yes | yes | yes |
| `Set.prototype.union`, `Set.prototype.intersection`, `Set.prototype.difference`, `Set.prototype.symmetricDifference`, `Set.prototype.isSubsetOf`, `Set.prototype.isSupersetOf`, `Set.prototype.isDisjointFrom` | ES2025 | yes | yes | yes |

<!-- end of built-ins -->

- `Temporal` is not added, as it is too large to be worth it beside the runtimes
  that have it: on Node.js 24 use the `temporal-polyfill` package
- Bun's own `Math.sumPrecise` is off by one in the last digit for some very
  large and very small numbers (seen in 1.4.5), and is left as it is
- Where an array is full, `setFromBase64` of every engine goes on reading the
  text and throws for what is no base64 there, where the specification stops;
  the one added here stops

## Not finished yet

None of these is in a finished edition, so the package does not promise them,
and each may still change

| Proposal | Stage | Today |
| --- | --- | --- |
| Decorators and `accessor` | 2.7 | no engine has them, and nothing here compiles them: wrap the class or method in a function, and write a getter and a setter |
| `import defer` | 3 | read, but the dev server loads the module at once |
| `import source` | 3 | for WebAssembly modules, and not read |
| `import bytes from "./a.bin" with { type: "bytes" }` | 2.7 | read the file with `readFile` |
