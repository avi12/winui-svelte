import type { ConsumerApp, Runtime } from "#scripts/consumer/consumer-app.ts";

/**
 * What a user does with the installed package, each from the first command to
 * a window that shows the right thing. A bug that reached a published version
 * gets its scenario, or a step in one, in this folder.
 */
export interface Scenario {
  readonly name: string;

  /** Where it says something; both by default. */
  readonly runtimes?: readonly Runtime[];
  readonly run: (options: {
    readonly app: ConsumerApp;
    readonly runtime: Runtime;
  }) => Promise<void>;
}
