import { Runtime } from "#scripts/consumer/consumer-app.ts";
import { BACKGROUND_FILE, LABEL_FILE, labelModule } from "./label.ts";
import { restartInPlace } from "./dev-run.ts";
import type { Scenario } from "./scenario.ts";
import path from "node:path";

const BACKGROUND = `import { defineBackground } from "winui-svelte/entrypoints";
import { label } from "../label.ts";

const TICK_MILLISECONDS = 100;

export default defineBackground({
  main() {
    setInterval(() => console.log("label", label()), TICK_MILLISECONDS);
  }
});
`;

/** The `winui` command, from an empty folder to a build. */
export const scaffoldedApp: Scenario = {
  name: "winui init, dev and build: the scaffolded app runs, follows a save, and again after package.json changed",
  async run({ app, runtime }) {
    app.run({
      runtime,
      command: ["init"]
    });
    const template = app.start({
      runtime,
      command: ["dev"]
    });
    try {
      await template.shows(/started/u);
    } finally {
      template.stop();
    }

    app.write({
      file: LABEL_FILE,
      text: labelModule("one")
    });
    app.write({
      file: BACKGROUND_FILE,
      text: BACKGROUND
    });
    const background = app.start({
      runtime,
      command: ["dev"]
    });
    try {
      await background.shows(/label one/u);

      // Under Bun a background runs its bundle and takes a change when it starts again
      if (runtime === Runtime.NODE) {
        await restartInPlace({
          app,
          background,
          shown: /label two/u
        });
        app.write({
          file: LABEL_FILE,
          text: labelModule("three")
        });
        await background.shows(/label three/u);
      }
    } finally {
      background.stop();
    }

    app.run({
      runtime,
      command: ["build"]
    });
    const built = app.start({
      runtime,
      file: path.join("dist-app", "main.js")
    });
    try {
      await built.shows(runtime === Runtime.NODE ? /label three/u : /label one/u);
    } finally {
      built.stop();
    }
  }
};
