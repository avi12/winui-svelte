// A process of its own for exit.test.ts: arms (or not), then ends the way the scenario says.
import { EXIT_SCENARIOS, LARGE_OUTPUT_BYTES } from "./exit-scenarios.ts";
import { assertDotnetExitArmed } from "#src/dotnet/host/exit.js";
import { armDotnetExit } from "#src/dotnet/loading/main.js";
import { writeSync } from "node:fs";
import { createRequire } from "node:module";
import { isMainThread, parentPort, Worker } from "node:worker_threads";

const STDOUT = 1;
const REQUESTED_CODE = 3;

function loadClr() {
  assertDotnetExitArmed();
  const dotnet = createRequire(process.argv[3] ?? import.meta.url)("node-api-dotnet/net10.0");
  writeSync(STDOUT, `clr ${dotnet.System.Environment.Version.toString()}\n`);
}

const scenarios = {
  [EXIT_SCENARIOS.SUCCESS]() {
    armDotnetExit();
    armDotnetExit();
    process.exit(0);
  },
  [EXIT_SCENARIOS.FAILURE]() {
    armDotnetExit();
    process.exit(1);
  },
  [EXIT_SCENARIOS.EXIT_CODE]() {
    armDotnetExit();
    process.exitCode = REQUESTED_CODE;
  },
  [EXIT_SCENARIOS.THROW]() {
    armDotnetExit();
    throw new Error("uncaught on purpose");
  },
  [EXIT_SCENARIOS.LATER_LISTENER]() {
    process.on("exit", () => writeSync(STDOUT, "earlier\n"));
    armDotnetExit();
    process.on("exit", code => writeSync(STDOUT, `later ${code}\n`));
    process.once("exit", () => {
      writeSync(STDOUT, "once\n");
      process.exitCode = REQUESTED_CODE;
    });
  },
  [EXIT_SCENARIOS.THROWING_LISTENER]() {
    armDotnetExit();
    process.on("exit", () => {
      throw new Error("listener failed on purpose");
    });
  },
  [EXIT_SCENARIOS.LARGE_OUTPUT]() {
    armDotnetExit();
    process.stdout.write("x".repeat(LARGE_OUTPUT_BYTES));
    process.exit(0);
  },
  [EXIT_SCENARIOS.UNARMED]() {
    assertDotnetExitArmed();
  },
  [EXIT_SCENARIOS.CLR]() {
    armDotnetExit();
    loadClr();
    process.exit(0);
  },
  [EXIT_SCENARIOS.CLR_ON_WORKER]() {
    armDotnetExit();
    new Worker(new URL(import.meta.url), { argv: process.argv.slice(2) }).once("message", () => process.exit(0));
  }
};
if (isMainThread) {
  const scenario = Object.values(EXIT_SCENARIOS).find(name => name === process.argv[2]);
  if (!scenario) {
    throw new Error(`Unknown scenario ${process.argv[2]}`);
  }

  scenarios[scenario]();
} else {
  loadClr();
  parentPort?.postMessage(null);
  // Stays alive, as the XAML thread does, until the main thread ends the process.
  parentPort?.on("message", () => {});
}
