import { winuiDiagnostics } from "./preprocess.ts";
import assert from "node:assert/strict";
import { test } from "node:test";
import { compile, preprocess } from "svelte/compiler";

const ROOT = "c:/app";
const ELSEWHERE = "d:/elsewhere";
const SELECTOR = /"(?<selector>.+)"/u;

function chip(unusedClass: string) {
  return `<script>
  import { TextBlock } from "winui-svelte/components";
</script>

<TextBlock class="title">Chip</TextBlock>

<style>
  .title { font-size: 12px; }
  .${unusedClass} { font-size: 12px; }
</style>
`;
}

// What svelte-check does with a component, with Svelte's compiler loaded in the folder `rootDir`
async function unusedSelectors({ files, rootDir }: {
  files: ReadonlyMap<string, string>;
  rootDir: string;
}) {
  const winui = winuiDiagnostics();
  const lowered = new Map<string, string>();
  for (const [filename, source] of files) {
    const { code } = await preprocess(source, winui.preprocess, { filename });
    lowered.set(filename, code);
  }

  return [...lowered].map(([filename, code]) => compile(code, {
    filename,
    rootDir,
    warningFilter: winui.warningFilter
  }).warnings.map(warning => `${warning.filename}: ${SELECTOR.exec(warning.message)?.groups?.["selector"]}`));
}

// 0.2.3 loaded the compiler of svelte-check while the project's folder was current, so its warnings
// named the files from there and each rule for an instance was reported as unused
test("a rule for an instance is used, whether Svelte names the file in full or from its root", async () => {
  const files = new Map([[`${ROOT}/src/Chip.svelte`, chip("nothing")]]);
  const namedInFull = await unusedSelectors({
    files,
    rootDir: ELSEWHERE
  });
  const namedFromRoot = await unusedSelectors({
    files,
    rootDir: ROOT
  });
  assert.deepEqual(namedInFull, [[`${ROOT}/src/Chip.svelte: .nothing`]]);
  assert.deepEqual(namedFromRoot, [["src/Chip.svelte: .nothing"]]);
});

test("a file given with backslashes is found under the slashes Svelte names it with", async () => {
  const unused = await unusedSelectors({
    files: new Map([[String.raw`c:\app\src\Chip.svelte`, chip("nothing")]]),
    rootDir: ELSEWHERE
  });
  assert.deepEqual(unused, [[`${ROOT}/src/Chip.svelte: .nothing`]]);
});

test("files whose paths end alike each keep their own unused rules", async () => {
  const unused = await unusedSelectors({
    files: new Map([
      [`${ROOT}/panels/src/Chip.svelte`, chip("inner")],
      [`${ROOT}/src/Chip.svelte`, chip("outer")],
      [`${ROOT}/src/MicroChip.svelte`, chip("micro")]
    ]),
    rootDir: ROOT
  });
  assert.deepEqual(unused, [
    ["panels/src/Chip.svelte: .inner"],
    ["src/Chip.svelte: .outer"],
    ["src/MicroChip.svelte: .micro"]
  ]);
});
