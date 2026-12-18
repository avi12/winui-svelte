import assert from "node:assert/strict";
import { test } from "node:test";
import { devRegistry } from "./dev-registry.ts";
import { commitSwap, formatSwapReport, noteUnswappable, onDevSwap, onDevSwapRolledBack, rollBackSwap } from "./swap-report.ts";

test("a committed swap reaches the listeners with what the registry gathered, once", () => {
  const registry = devRegistry();
  const reports: unknown[] = [];
  const stop = onDevSwap(report => reports.push(report));
  registry.keptOutcomes.push({
    name: "socket",
    isRecreated: false
  });
  registry.staleWorkers.add("audio-worker");
  noteUnswappable({
    subject: "a.ts",
    reason: "a native addon"
  });
  const report = commitSwap({ modules: ["a.ts", "b.ts"] });
  assert.deepEqual(reports, [report]);
  assert.deepEqual(report.workers, ["audio-worker"]);
  assert.equal(registry.keptOutcomes.length, 0);
  assert.equal(registry.staleWorkers.size, 0);
  assert.equal(commitSwap({ modules: [] }).unswappable.length, 0);
  stop();
  commitSwap({ modules: [] });
  assert.equal(reports.length, 2);
});

test("a rolled-back swap does not reach onDevSwap and drops what it gathered", () => {
  const registry = devRegistry();
  const committed: unknown[] = [];
  const rolledBack: unknown[] = [];
  const stopCommit = onDevSwap(report => committed.push(report));
  const stopRollback = onDevSwapRolledBack(rollback => rolledBack.push(rollback));
  registry.keptOutcomes.push({
    name: "socket",
    isRecreated: true
  });
  const error = new Error("does not compile");
  rollBackSwap({
    modules: ["a.ts"],
    error
  });
  assert.deepEqual(committed, []);
  assert.deepEqual(rolledBack, [{
    modules: ["a.ts"],
    error
  }]);
  assert.equal(registry.keptOutcomes.length, 0);
  stopCommit();
  stopRollback();
});

test("the line names modules, kept objects, workers and what could not swap", () => {
  const line = formatSwapReport({
    modules: ["a.ts"],
    kept: [{
      name: "socket",
      isRecreated: false
    }, {
      name: "store",
      isRecreated: true
    }],
    workers: ["uia-worker"],
    unswappable: [{
      subject: "b.ts",
      reason: "a native addon"
    }],
    closures: {
      repointed: 3,
      total: 4,
      sites: []
    }
  });
  assert.equal(
    line,
    "swapped 1 module; 1 kept object reused (socket); 1 kept object made again (store); 3 closures re-pointed across 4 sites; workers restart at their next use (uia-worker); not swapped: b.ts (a native addon)"
  );
});
