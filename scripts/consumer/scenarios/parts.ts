import { Runtime } from "#scripts/consumer/consumer-app.ts";
import type { ConsumerApp } from "#scripts/consumer/consumer-app.ts";
import { startDev } from "./dev-run.ts";
import type { DevProcess } from "./dev-run.ts";
import { BACKGROUND_FILE, LABEL_FILE, labelModule } from "./label.ts";
import type { Scenario } from "./scenario.ts";
import { setTimeout as sleep } from "node:timers/promises";

// The parts of a background under a real `winui dev`: from source the hot
// swap rewrites no function of the app, so what an edit does to the text of a
// part's `start`, by which a part restarts or not, shows only here.

// For the watcher to see the files the app loaded, and for a restart that should not come
const SETTLE_MILLISECONDS = 2000;
const PART_STARTED = /^(?:storage|tray|clock|migrations|added|ledger) begins/gmu;

const PARTS_BACKGROUND = `import { defineBackground, definePart, PartRerun } from "winui-svelte/entrypoints";
import { label } from "../label.ts";

const TICK_MILLISECONDS = 100;

const migrations = definePart({
  name: "migrations",
  rerun: PartRerun.ASKED,
  start() {
    console.log("migrations begins one");
  }
});

const storage = definePart({
  name: "storage",
  uses: ["migrations"],
  start({ previous }) {
    console.log("storage begins one previous", JSON.stringify(previous));
    return { opened: "one" };
  },
  stop(database) {
    return { reused: database.opened };
  }
});

const tray = definePart({
  name: "tray",
  uses: ["storage"],
  start({ uses }) {
    console.log("tray begins with storage", uses.storage.opened);
  }
});

const clock = definePart({
  name: "clock",
  start() {
    console.log("clock begins");
    return setInterval(() => {
      console.log("tick one label", label());
    }, TICK_MILLISECONDS);
  },
  stop: timer => clearInterval(timer)
});

// Calls a function of another module, which only \`follows\` tells it to watch
const ledger = definePart({
  name: "ledger",
  follows: () => [label],
  start() {
    console.log("ledger begins", label());
  }
});

export default defineBackground({
  parts: [migrations, storage, tray, clock, ledger],
  main() {
    console.log("main begins");
  }
});
`;

const ADDED_PART = `const added = definePart({
  name: "added",
  start() {
    console.log("added begins", basename("folder/file"));
  }
});

`;

// Saves the background, waits for what the save shows, and checks which parts started because of it
async function save({ app, background, edits, shown, started }: {
  readonly app: ConsumerApp;
  readonly background: DevProcess;
  readonly edits: readonly (readonly [from: string, to: string])[];
  readonly shown: RegExp;
  readonly started: readonly string[];
}) {
  const count = background.matches(PART_STARTED).length;
  let text = app.read(BACKGROUND_FILE);
  for (const [from, to] of edits) {
    if (!text.includes(from)) {
      throw new Error(`the background has no ${JSON.stringify(from)}`);
    }

    text = text.replace(from, () => to);
  }

  app.write({
    file: BACKGROUND_FILE,
    text
  });
  await background.shows(shown);
  await sleep(SETTLE_MILLISECONDS);
  const names = background.matches(PART_STARTED).slice(count).map(line => line.split(" ")[0]).join(", ");
  const expected = started.join(", ");
  if (names !== expected) {
    throw new Error(`the save that shows ${shown} started "${names}", not "${expected}"`);
  }
}

/** What docs/guide/hot-swap-parts.md promises. */
export const partsSwap: Scenario = {
  name: "a background's parts restart when their own start changes, with the parts that use them, and never otherwise",
  // Under Bun a background runs its bundle, which a save does not reach
  runtimes: [Runtime.NODE],
  async run({ app, runtime }) {
    const background = startDev({
      app,
      runtime,
      files: {
        [LABEL_FILE]: labelModule("one"),
        [BACKGROUND_FILE]: PARTS_BACKGROUND
      }
    });
    function saved(options: Omit<Parameters<typeof save>[0], "app" | "background">) {
      return save({
        app,
        background,
        ...options
      });
    }

    try {
      await background.shows(/tick one label one/u);
      await sleep(SETTLE_MILLISECONDS);

      app.write({
        file: LABEL_FILE,
        text: labelModule("two")
      });
      await background.shows(/tick one label two/u);
      // The module of a function a part only calls: `follows` is what makes the part start again
      await background.shows(/ledger begins two/u);
      await sleep(SETTLE_MILLISECONDS);
      const restarted = background.matches(PART_STARTED).slice(5).map(line => line.split(" ")[0]).join(", ");
      if (restarted !== "ledger") {
        throw new Error(`the save of a followed module started "${restarted}", not "ledger"`);
      }

      // A closure inside `start` swaps under the timer that holds it
      await saved({
        edits: [["tick one", "tick two"]],
        shown: /tick two label two/u,
        started: []
      });
      const starts = background.matches(PART_STARTED).length;
      if (starts !== 6) {
        throw new Error(`the parts started ${starts} times`);
      }

      // An import and a part above the others renumber what the hot swap makes up in them
      await saved({
        edits: [
          ["import { label }", "import { basename } from \"node:path\";\nimport { label }"],
          ["const migrations", `${ADDED_PART}const migrations`],
          ["parts: [", "parts: [added, "]
        ],
        shown: /added begins file/u,
        started: ["added"]
      });

      await saved({
        edits: [["storage begins one", "storage begins two"], ["opened: \"one\"", "opened: \"two\""]],
        shown: /storage begins two previous \{"reused":"one"\}\n[^]*tray begins with storage two/u,
        started: ["storage", "tray"]
      });

      // Neither this save nor the ones after it run the migrations
      await saved({
        edits: [["migrations begins one", "migrations begins two"]],
        shown: /part migrations is pending \(changed\): run it with `winui part migrations` or start the app again/u,
        started: []
      });

      await saved({
        edits: [["return { opened: \"two\" }", "throw new Error(\"no disk\")"]],
        // The failed start logs its own line before it throws; the last working one runs again with tray, which uses it
        shown: /part storage threw while it started: no disk[^]*part storage runs its last working definition again/u,
        started: ["storage", "storage", "tray"]
      });
      await saved({
        edits: [["throw new Error(\"no disk\")", "return { opened: \"three\" }"]],
        // With what the last good run left
        shown: /storage begins two previous \{"reused":"two"\}\n[^]*tray begins with storage three/u,
        started: ["storage", "tray"]
      });

      await saved({
        edits: [["main begins", "main begins again"]],
        shown: /main changed and was not run again/u,
        started: []
      });
      const mains = background.matches(/^main begins.*$/gmu);
      if (mains.length !== 1) {
        throw new Error(`main ran ${mains.length} times`);
      }
    } finally {
      background.stop();
    }
  }
};
