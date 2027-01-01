import { attachedBuild } from "./attach.ts";
import { helpAsked, mainOnce, threadModule } from "./background.ts";
import { productionBuild, swappableBuild } from "./build.ts";
import { configFilesKeepTheApp, importedXamlSwaps } from "./config.ts";
import { gettingStarted } from "./getting-started.ts";
import { installs } from "./install.ts";
import { serverFileTakenLive } from "./server.ts";
import { overlayStaysOpen } from "./overlay.ts";
import { partsSwap } from "./parts.ts";
import { savesAfterRandomReplacements, savesAfterReplacements, savesBetweenSpacedReplacements } from "./replaced-server.ts";
import { scaffoldedApp } from "./scaffold.ts";
import type { Scenario } from "./scenario.ts";
import { everyModule } from "./serve-modules.ts";
import { windowWorkerSwap, workerSwap } from "./workers.ts";

/** Every scenario, in the order they run; each area has its file here. */
export const SCENARIOS: readonly Scenario[] = [
  gettingStarted,
  everyModule,
  productionBuild,
  swappableBuild,
  attachedBuild,
  scaffoldedApp,
  helpAsked,
  mainOnce,
  partsSwap,
  savesAfterReplacements,
  savesBetweenSpacedReplacements,
  savesAfterRandomReplacements,
  overlayStaysOpen,
  workerSwap,
  windowWorkerSwap,
  configFilesKeepTheApp,
  importedXamlSwaps,
  threadModule,
  serverFileTakenLive,
  ...installs
];
