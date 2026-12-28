import type { Part } from "./define-part.ts";
import { definePart, PartRerun } from "./define-part.ts";
import { partsRegistry } from "./part-group.ts";
import { runParts } from "./run-parts.ts";
import { listParts, PartStatus, PendingPartOutcome, runPendingPart } from "./sync-parts.ts";
import { commitSwap } from "#src/dev/runtime/swap-report.js";
import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";

globalThis.__WINUI_DEV__ = true;

const GROUP = "app";

interface FakePart {
  readonly name: string;
  readonly events: string[];
  /** The text the hot swap would leave of `start`; the wiring signature reads it. */
  readonly text?: string;
  readonly uses?: readonly string[];
  readonly rerun?: PartRerun;
  readonly isFailing?: boolean;
  readonly stopped?: unknown;
  /** Collects `name:reason` of each stop. */
  readonly reasons?: string[];
}

function fake({ name, events, text = `start ${name}`, uses, rerun, isFailing = false, stopped, reasons }: FakePart) {
  const start = Object.assign(
    (context: { readonly previous: unknown }) => {
      events.push(`start ${name} previous=${String(context.previous)}`);

      if (isFailing) {
        throw new Error(`${name} failed`);
      }

      return `value of ${name}`;
    },
    { toString: () => text }
  );
  return definePart({
    name,
    start,
    stop(_value, { reason }) {
      events.push(`stop ${name}`);
      reasons?.push(`${name}:${reason}`);
      return stopped;
    },
    ...uses !== undefined && {
       uses 
    },
    ...rerun !== undefined && {
       rerun 
    }
  });
}

function startedNames(events: readonly string[]) {
  return events.filter(event => event.startsWith("start ")).map(event => event.split(" ")[1]);
}

function groupOf() {
  const group = partsRegistry().groups.get(GROUP);
  assert.ok(group);
  return group;
}

async function begin(parts: readonly Part[]) {
  await runParts({
    name: GROUP,
    parts: () => parts,
    report: () => undefined
  });
}

async function save(parts: readonly Part[]) {
  await runParts({
    name: GROUP,
    parts: () => parts
  });
  commitSwap({ modules: [] });
  await groupOf().queue;
}

beforeEach(() => {
  const { groups } = partsRegistry();
  for (const group of groups.values()) {
    group.unwatch?.();
  }

  groups.clear();
});

test("an edit inside a closure restarts nothing, since only the site names in start's text change", async () => {
  const events: string[] = [];
  await begin([fake({
     name: "storage",
     events,
     text: "start() { __winuiClosure.define({ site: \"a.ts:1:1\" }); }" 
  })]);
  events.length = 0;
  await save([fake({
     name: "storage",
     events,
     text: "start() { __winuiClosure.define({ site: \"a.ts:9:4\" }); }" 
  })]);
  assert.deepEqual(events, []);
});

test("an edit of start restarts that part and the parts that use it, not the others", async () => {
  const events: string[] = [];
  const before = [
    fake({
       name: "storage",
       events 
    }),
    fake({
       name: "tray",
       events,
       uses: ["storage"] 
    }),
    fake({
       name: "timer",
       events 
    })
  ];
  await begin(before);
  events.length = 0;
  await save([
    fake({
       name: "storage",
       events,
       text: "start storage, edited" 
    }),
    fake({
       name: "tray",
       events,
       uses: ["storage"] 
    }),
    fake({
       name: "timer",
       events 
    })
  ]);
  assert.deepEqual(events.filter(event => event.startsWith("stop ")), ["stop tray", "stop storage"]);
  assert.deepEqual(startedNames(events), ["storage", "tray"]);
});

test("a sibling part and a renumbered import restart nothing", async () => {
  const events: string[] = [];
  const text = (index: number) => `start() { __vite_ssr_import_${index}__.open(__winuiScope${index}, __winuiCopy${index}); }`;
  await begin([fake({
     name: "storage",
     events,
     text: text(1) 
  })]);
  events.length = 0;
  await save(
          [
    fake({
       name: "added",
       events 
    }),
    fake({
       name: "storage",
       events,
       text: text(4) 
    })
  ].reverse()
        );
  assert.deepEqual(startedNames(events), ["added"]);
  assert.equal(events.some(event => event.startsWith("stop ")), false);
});

test("a part that is gone stops, and what stop returns reaches the next start", async () => {
  const events: string[] = [];
  await begin([
    fake({
       name: "timer",
       events,
       stopped: {
       ticks: 7 
    } 
    }),
    fake({
       name: "other",
       events 
    })
  ]);
  events.length = 0;
  await save([fake({
     name: "other",
     events 
  })]);
  assert.deepEqual(events, ["stop timer"]);

  events.length = 0;
  await save([fake({
     name: "other",
     events,
     text: "other, edited",
     stopped: "carried" 
  })]);
  await save([fake({
     name: "other",
     events,
     text: "other, edited again" 
  })]);
  assert.deepEqual(events, [
    "stop other", "start other previous=undefined", "stop other", "start other previous=carried"
  ]);
});

test("a start that throws is reported, the last working definitions run again and the next save recovers", async () => {
  const events: string[] = [];
  const lines: string[] = [];
  await begin([fake({
     name: "storage",
     events 
  }), fake({
     name: "tray",
     events,
     uses: ["storage"] 
  })]);
  groupOf().say = line => lines.push(line);
  events.length = 0;
  await save([
    fake({
       name: "storage",
       events,
       text: "broken",
       isFailing: true 
    }),
    fake({
       name: "tray",
       events,
       uses: ["storage"] 
    })
  ]);
  assert.deepEqual(listParts().map(part => part.status), [PartStatus.RUNNING, PartStatus.RUNNING]);
  assert.ok(lines.some(line => line.includes("storage threw while it started: storage failed")));
  events.length = 0;
  await save([
    fake({
       name: "storage",
       events,
       text: "fixed" 
    }),
    fake({
       name: "tray",
       events,
       uses: ["storage"] 
    })
  ]);
  assert.deepEqual(startedNames(events), ["storage", "tray"]);
  assert.deepEqual(listParts().map(part => part.status), [PartStatus.RUNNING, PartStatus.RUNNING]);
});

test("an ASKED part starts with the app, and runs again only when asked", async () => {
  const events: string[] = [];
  const asked = (text: string) => fake({
     name: "migrations",
     events,
     rerun: PartRerun.ASKED,
     text 
  });
  await begin([asked("v1"), fake({
     name: "storage",
     events,
     uses: ["migrations"] 
  })]);
  assert.deepEqual(startedNames(events), ["migrations", "storage"]);

  events.length = 0;
  await save([asked("v2"), fake({
     name: "storage",
     events,
     uses: ["migrations"] 
  }), fake({
     name: "later",
     events 
  })]);
  assert.deepEqual(startedNames(events), ["later"]);
  const migrations = listParts().find(part => part.name === "migrations");
  assert.equal(migrations?.status, PartStatus.PENDING);

  events.length = 0;
  assert.equal(await runPendingPart("migrations"), PendingPartOutcome.RAN);
  assert.deepEqual(startedNames(events), ["migrations", "storage"]);
  assert.equal(await runPendingPart("migrations"), PendingPartOutcome.NOT_PENDING);
});

test("a new ASKED part is pending, never started by a sync", async () => {
  const events: string[] = [];
  await begin([fake({
     name: "storage",
     events 
  })]);
  events.length = 0;
  const lines: string[] = [];
  groupOf().say = line => lines.push(line);
  await save([fake({
     name: "storage",
     events 
  }), fake({
     name: "install",
     events,
     rerun: PartRerun.ASKED 
  })]);
  assert.deepEqual(events, []);
  // It names the command that runs it
  assert.ok(lines.includes("part install is pending (not started): run it with `winui part install` or start the app again"), lines.join("\n"));
  assert.equal(listParts().find(part => part.name === "install")?.status, PartStatus.PENDING);
  await save([fake({
     name: "storage",
     events 
  }), fake({
     name: "install",
     events,
     rerun: PartRerun.ASKED 
  })]);
  assert.deepEqual(events, []);
  assert.equal(await runPendingPart("install"), PendingPartOutcome.RAN);
  assert.deepEqual(events, ["start install previous=undefined"]);
});

test("parts that name a later or unknown part are refused and the running ones go on", async () => {
  const events: string[] = [];
  const lines: string[] = [];
  await begin([fake({
     name: "storage",
     events 
  })]);
  groupOf().say = line => lines.push(line);
  await save([fake({
     name: "tray",
     events,
     uses: ["missing"] 
  }), fake({
     name: "storage",
     events 
  })]);
  assert.ok(lines.some(line => line.includes("not applied")));
  assert.equal(listParts().find(part => part.name === "storage")?.status, PartStatus.RUNNING);
});

test("stop is told why: a restart, a removal and a part run by name", async () => {
  const events: string[] = [];
  const reasons: string[] = [];
  const asked = (text: string) => fake({
    name: "migrations",
    events,
    reasons,
    text,
    rerun: PartRerun.ASKED
  });
  await begin([
    fake({
      name: "storage",
      events,
      reasons
    }),
    fake({
      name: "tray",
      events,
      reasons,
      uses: ["storage"]
    }),
    fake({
      name: "timer",
      events,
      reasons
    }),
    asked("v1")
  ]);
  await save([
    fake({
      name: "storage",
      events,
      reasons,
      text: "edited"
    }),
    fake({
      name: "tray",
      events,
      reasons,
      uses: ["storage"]
    }),
    asked("v2")
  ]);
  // The edited part and its user restart; the timer is gone; the asked part waits
  assert.deepEqual(reasons.toSorted(), ["storage:restart", "timer:removed", "tray:restart"]);
  reasons.length = 0;
  assert.equal(await runPendingPart("migrations"), PendingPartOutcome.RAN);
  assert.deepEqual(reasons, ["migrations:restart"]);
});

test("a part whose new start throws runs its last working definition again", async () => {
  const events: string[] = [];
  await begin([fake({
    name: "window",
    events,
    text: "good"
  })]);
  events.length = 0;
  await save([fake({
    name: "window",
    events,
    text: "broken",
    isFailing: true
  })]);
  assert.deepEqual(events, ["stop window", "start window previous=undefined", "start window previous=undefined"]);
  assert.equal(listParts().find(({ name }) => name === "window")?.status, PartStatus.RUNNING);
  // Fixed at the next save: the part restarts with the new definition
  events.length = 0;
  await save([fake({
    name: "window",
    events,
    text: "fixed"
  })]);
  assert.deepEqual(startedNames(events), ["window"]);
});

test("a save of the module that declared a part restarts it though its start reads the same", async () => {
  const events: string[] = [];
  const first = fake({
    name: "window",
    events
  });
  await begin([first]);
  events.length = 0;
  const { partModule } = await import("./part-module.ts");
  const module = partModule(first);
  assert.ok(module);
  await runParts({
    name: GROUP,
    parts: () => [fake({
      name: "window",
      events
    })]
  });
  commitSwap({ modules: [module] });
  await groupOf().queue;
  assert.deepEqual(startedNames(events), ["window"]);
});

test("a swap that restarts no part says which part keeps its old top-level code", async () => {
  const events: string[] = [];
  const lines: string[] = [];
  await runParts({
    name: GROUP,
    parts: () => [fake({
      name: "window",
      events
    })],
    report: line => lines.push(line)
  });
  commitSwap({ modules: ["C:/app/factory.ts"] });
  await groupOf().queue;
  assert.ok(lines.some(line => line.includes("window") && line.includes("no part")));
});
