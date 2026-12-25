import type { SwapPlan } from "./plan-swap.ts";
import { SwapRestartReason } from "#src/vite/dev/swap/state/swap-result.js";

/** The side of a plan that touches the world: the server, the window and the C# build. */
export interface SwapShell {
  report(line: string): void;
  /** Has the module server start again in place, once whatever caused `reason` is whole. */
  requestServer(reason: SwapRestartReason): void;
  sendAsset(file: string): void;
  noteRestart(reason: SwapRestartReason): void;
  /** Loads the C# rebuild code; called only when a `.cs` file changed. */
  loadRebuilder(): Promise<(files: readonly string[]) => void>;
}

/** Executes a plan. A reason that cannot swap is reported and left pending; only a dependency restarts the module server, in place. */
export async function applyPlan({ plan, shell }: {
  readonly plan: SwapPlan;
  readonly shell: SwapShell;
}) {
  for (const reason of plan.restart) {
    const isDependency = reason === SwapRestartReason.DEPENDENCY;
    shell.report(isDependency ? "[vite] a dependency changed; the module server restarts in place and the window keeps running" : `[vite] a ${reason} change cannot swap live; the window keeps running until the app is reloaded`);
    shell.noteRestart(reason);

    if (isDependency) {
      shell.requestServer(reason);
    }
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
