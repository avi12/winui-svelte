import { helpAsked, mainOnce } from "./background.ts";
import { productionBuild, swappableBuild } from "./build.ts";
import { gettingStarted } from "./getting-started.ts";
import { scaffoldedApp } from "./scaffold.ts";
import type { Scenario } from "./scenario.ts";
import { everyModule } from "./serve-modules.ts";

/** Every scenario, in the order they run; each area has its file here. */
export const SCENARIOS: readonly Scenario[] = [
  gettingStarted,
  everyModule,
  productionBuild,
  swappableBuild,
  scaffoldedApp,
  helpAsked,
  mainOnce
];
