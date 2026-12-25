import { helloFile, NOTE_FILE, writeHello } from "./hello.ts";
import type { Scenario } from "./scenario.ts";

/** The guide, from its files to two saves. */
export const gettingStarted: Scenario = {
  name: "the getting started guide: a window under the dev server follows a saved style and text",
  async run({ app, runtime }) {
    writeHello(app);
    for (const file of ["vite.config.ts", "main.ts"]) {
      app.write({
        file,
        text: helloFile(file)
      });
    }

    const window = app.start({
      runtime,
      file: "main.ts"
    });
    try {
      await window.shows(/title 24 Hello from WinUI .* latest no-te true/u);
      app.write({
        file: NOTE_FILE,
        text: "saved"
      });
      await window.shows(/ latest sa-ve-d true/u);
      app.edit({
        file: "App.svelte",
        from: "font-size: 24px",
        to: "font-size: 30px"
      });
      await window.shows(/title 30 Hello from WinUI/u);
      app.edit({
        file: "App.svelte",
        from: "Hello from WinUI",
        to: "Hello again"
      });
      await window.shows(/title 30 Hello again/u);
    } finally {
      window.stop();
    }
  }
};
