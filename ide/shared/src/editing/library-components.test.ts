import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, test } from "node:test";

import { libraryComponentsOf } from "./library-components.ts";

const root = await mkdtemp(path.join(tmpdir(), "library-components-"));
after(() =>
  rm(root, {
    recursive: true,
    force: true
  })
);

test("reads the components the installed library exports, through its re-exports", async () => {
  const components = path.join(root, "node_modules", "winui-svelte", "dist", "components");
  await mkdir(path.join(components, "generated"), { recursive: true });
  await writeFile(
    path.join(components, "index.d.ts"),
    'export * from "./generated/index.js";\nexport { default as Window } from "./hand-written/Window.svelte";\nexport type { WindowProps } from "./Window.d.svelte.ts";\n'
  );
  await writeFile(
    path.join(components, "generated", "index.d.ts"),
    'export { default as Button } from "./Button.svelte";\nexport type { ButtonProps } from "./Button.d.svelte.ts";\n'
  );
  await mkdir(path.join(root, "src"), { recursive: true });
  assert.deepEqual(await libraryComponentsOf(path.join(root, "src", "App.svelte")), ["Button", "Window"]);
});

test("is empty when the library is not installed", async () => {
  const lonely = await mkdtemp(path.join(tmpdir(), "library-components-none-"));
  assert.deepEqual(await libraryComponentsOf(path.join(lonely, "App.svelte")), []);
  await rm(lonely, {
    recursive: true,
    force: true
  });
});
