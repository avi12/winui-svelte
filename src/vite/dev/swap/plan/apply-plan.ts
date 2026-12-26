import type { SwapPlan } from "./plan-swap.ts";
import { SwapRestartReason } from "#src/vite/dev/swap/state/swap-result.js";

/** The side of a plan that touches the world: the server, the window and the C# build. */
export interface SwapShell {
  report(line: string): void;
  /** Has the module server start again in place, once whatever caused `reason` is whole. */
  requestServer(reason: SwapRestartReason): void;
  sendAsset(file: string): void;
  /** Has every thread's readers of the `.pri` file open it again. */
  sendResource(file: string): void;
  noteRestart(reason: SwapRestartReason): void;
  /** Loads the C# rebuild code; called only when a `.cs` file changed. */
  loadRebuilder(): Promise<(files: readonly string[]) => void>;
}

const PENDING_LINES: Readonly<Record<Exclude<SwapRestartReason, typeof SwapRestartReason.DEPENDENCY>, string>> = {
  [SwapRestartReason.NATIVE_ADDON]: "a native addon (.node) changed; Windows keeps the loaded copy of a DLL locked and in use for as long as the process lives, so the window keeps the old one and the new one loads when the app starts again",
  [SwapRestartReason.HOST_SCHEMA]: "the package's host schema (contract.json) changed; the C# host and the window agree on one schema when they start and neither can change it while the other runs, so the window keeps running on the old one until the app starts again",
  [SwapRestartReason.RESOURCE_SOURCE]: "a .resw file changed; the running app reads strings only from the .pri that makepri builds from it, so build the .pri again and the window reads the new strings at once",
  [SwapRestartReason.UNTRACKED_XAML]: "a .xaml file changed that no module imports; only the code that read it can read it again, so the window shows the old XAML until that code runs again (import it with ?raw and a save shows at once)"
};

/** The log line for a change that cannot swap, with what is pending and why. */
export function pendingLine(reason: Exclude<SwapRestartReason, typeof SwapRestartReason.DEPENDENCY>) {
  return `[vite] ${PENDING_LINES[reason]}`;
}

/** Executes a plan. A reason that cannot swap is reported and left pending; only a dependency restarts the module server, in place. */
export async function applyPlan({ plan, shell }: {
  readonly plan: SwapPlan;
  readonly shell: SwapShell;
}) {
  for (const reason of plan.restart) {
    if (reason === SwapRestartReason.DEPENDENCY) {
      shell.report("[vite] a dependency changed; the module server restarts in place and the window keeps running");
      shell.noteRestart(reason);
      shell.requestServer(reason);
      continue;
    }

    shell.report(pendingLine(reason));
    shell.noteRestart(reason);
  }

  for (const file of plan.resources) {
    shell.report(`[vite] ${file} changed; every reader that opened it reads the new file`);
    shell.sendResource(file);
  }

  for (const file of plan.assets) {
    shell.sendAsset(file);
  }

  if (plan.dotnet.length === 0) {
    return;
  }

  const rebuild = await shell.loadRebuilder();
  rebuild(plan.dotnet);
}
