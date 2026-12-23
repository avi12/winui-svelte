import { startModuleServer } from "#src/vite/dev/server.js";
import { WINDOW_ENVIRONMENT } from "#src/vite/plugins/plugin.js";
import assert from "node:assert/strict";
import path from "node:path";
import { test } from "node:test";

// In 0.2.2 and before, one name taken from "winui-svelte" loaded every control
// there is: a window that shows ten of them opened in 12 s instead of 5.

const EXAMPLES_FOLDER = path.join(import.meta.dirname, "..", "..", "..", "..", "examples");
const GENERATED_COMPONENT = /\/components\/generated\/\w+\.svelte$/u;
const CONTROLS_AT_MOST = 40;

const ENTRIES = {
  "a component's import": "/composition/CompositionApp.svelte",
  "a window thread's import, made as it runs": "/counter/window.ts"
};
for (const [form, entry] of Object.entries(ENTRIES)) {
  test(`${form} of a name from the package's main entry loads the controls the window uses, not all of them`, async () => {
    const server = await startModuleServer({ root: EXAMPLES_FOLDER });
    try {
      const environment = server.environments[WINDOW_ENVIRONMENT];
      assert.ok(environment !== undefined);
      const asked = new Set([entry]);
      for (const url of asked) {
        const fetched = await environment.fetchModule(url);
        const compiled = "id" in fetched ? environment.moduleGraph.getModuleById(fetched.id)?.transformResult : null;
        // What Node loads itself goes by a package's name
        const imports = [...compiled?.deps ?? [], ...compiled?.dynamicDeps ?? []].filter(imported => imported.startsWith("/"));
        for (const imported of imports) {
          asked.add(imported);
        }
      }

      const controls = [...asked].filter(url => GENERATED_COMPONENT.test(url));
      assert.ok(asked.size > CONTROLS_AT_MOST, "the window's modules were followed");
      assert.ok(controls.length < CONTROLS_AT_MOST, `${controls.length} controls were loaded`);
    } finally {
      await server.close();
    }
  });
}
