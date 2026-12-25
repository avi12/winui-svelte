import type { ConsumerApp } from "#scripts/consumer/consumer-app.ts";
import { LABEL_FILE, labelModule } from "./label.ts";

/** A process `ConsumerApp.start` began. */
export type DevProcess = ReturnType<ConsumerApp["start"]>;

/** Saves a change of the label, then a change of `package.json`, which restarts the dev run in place. */
export async function restartInPlace({ app, background, shown }: {
  readonly app: ConsumerApp;
  readonly background: DevProcess;
  readonly shown: RegExp;
}) {
  app.write({
    file: LABEL_FILE,
    text: labelModule("two")
  });
  await background.shows(shown);
  app.edit({
    file: "package.json",
    from: "\"private\":true",
    to: "\"private\":true,\"version\":\"1.0.1\""
  });
  await background.shows(/restarts in place/u);
}
