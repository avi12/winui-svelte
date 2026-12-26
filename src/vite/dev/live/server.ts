import { LiveEvent } from "./events.ts";
import { changeRouter } from "./route-change.ts";
import { WINDOW_ENVIRONMENT, WORKER_ENVIRONMENT } from "#src/vite/plugins/plugin.js";
import { applyPlan } from "#src/vite/dev/swap/plan/apply-plan.js";
import { planSwap } from "#src/vite/dev/swap/plan/plan-swap.js";
import type { SwapRestartReason } from "#src/vite/dev/swap/state/swap-result.js";
import { SwapResultKind } from "#src/vite/dev/swap/state/swap-result.js";
import type { SwapEvent } from "#src/vite/dev/swap/state/swap-state.js";
import { SwapEventKind } from "#src/vite/dev/swap/state/swap-state.js";
import { coalesce } from "#src/vite/dev/swap/timing/coalesce.js";
import { lazy } from "#src/vite/dev/swap/timing/lazy.js";
import { isOwnContract } from "./dependencies/package-identity.ts";
import path from "node:path";
import type { Plugin } from "vite";

/**
 * The dev server's half of what no module graph covers: dependencies and
 * assets (the externalized files are `external-versions.ts`'s).
 */
const SETTLE_MILLISECONDS = 500;

/**
 * Settles the changes into one plan (`planSwap`) and executes it: restarts the
 * server in place when the dependencies change (its resolver caches them; the
 * window's process and port stay), tells the window of a changed asset, and
 * rebuilds C# projects, loading that code on the first `.cs` change.
 */
export function liveFilesPlugin({ dispatch, requestServer }: {
  readonly dispatch: (event: SwapEvent) => void;
  /** Has the dev server start again in place for `reason`, once whatever caused it is whole. */
  readonly requestServer: (reason: SwapRestartReason) => Promise<void>;
}) {
  return {
    name: "winui-svelte:live-files",
    configureServer(server) {
      const { root } = server.config;
      // The window and the dev workers alike: an image or a library is the process's, whichever thread made it
      function sendToThreads({ event, data }: {
        event: string;
        data: string;
      }) {
        for (const name of [WINDOW_ENVIRONMENT, WORKER_ENVIRONMENT]) {
          server.environments[name]?.hot.send(event, data);
        }
      }

      const manifestFolder = path.dirname(path.join(root, "package.json"));
      const loadRebuilder = lazy(async () => {
        const { dotnetRebuilder } = await import("./dotnet-rebuild.ts");
        return dotnetRebuilder({
          root,
          report: line => server.config.logger.error(line),
          rebuilt: assembly => sendToThreads({
            event: LiveEvent.DOTNET,
            data: assembly
          })
        });
      });
      const changes = coalesce<string>({
        delay: SETTLE_MILLISECONDS,
        flush(files) {
          dispatch({ kind: SwapEventKind.SETTLED });
          const plan = planSwap({
            changes: [...files],
            graph: {
              manifestFolder,
              isOwnContract,
              isModule: file => (server.environments[WINDOW_ENVIRONMENT]?.moduleGraph.getModulesByFile(file)?.size ?? 0) > 0
            }
          });
          applyPlan({
            plan,
            shell: {
              report: line => server.config.logger.warn(line),
              noteRestart: reason => dispatch({
                kind: SwapEventKind.FINISHED,
                result: {
                  kind: SwapResultKind.RESTART,
                  reason
                }
              }),
              requestServer(reason) {
                requestServer(reason).catch((error: unknown) => server.config.logger.error(String(error)));
              },
              sendAsset: file => sendToThreads({
                event: LiveEvent.ASSET,
                data: file
              }),
              sendResource: file => sendToThreads({
                event: LiveEvent.RESOURCE,
                data: file
              }),
              loadRebuilder
            }
          }).catch((error: unknown) => server.config.logger.error(String(error)));
        }
      });
      const route = changeRouter({
        sendAsset: file => sendToThreads({
          event: LiveEvent.ASSET,
          data: file
        }),
        rebuild(files) {
          loadRebuilder().then(rebuild => rebuild(files)).catch((error: unknown) => server.config.logger.error(String(error)));
        },
        later(file) {
          dispatch({ kind: SwapEventKind.CHANGED });
          changes.add(path.resolve(file));
        }
      });
      for (const event of ["add", "change", "unlink"] as const) {
        server.watcher.on(event, route);
      }
    }
  } satisfies Plugin;
}
