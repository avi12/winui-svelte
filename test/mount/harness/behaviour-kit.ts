import type { Failure } from "#test/mount/mount-report.ts";
import { flushSync } from "svelte";
import { trace } from "#test/mount/harness/connectors.ts";
import type { Connect } from "#test/mount/harness/connectors.ts";
import { open } from "#test/mount/harness/samples.svelte.ts";

/** The checks' shared steps: a named check that records its failure, and the component by name. */
export function createBehaviourKit({ connectors, failures }: {
  connectors: Map<string, Connect>;
  failures: Failure[];
}) {
  let count = 0;
  function check({ name, action }: {
    name: string;
    action: () => void;
  }) {
    count++;
    trace(`behaviour ${name}`);
    try {
      action();
    } catch (error) {
      failures.push({
        name: `behaviour: ${name}`,
        step: "check",
        message: error instanceof Error ? error.message : String(error)
      });
    }
  }

  function connectorFor(name: string) {
    const connect = connectors.get(name);
    const isUnknown = connect === undefined;
    if (isUnknown) {
      throw new Error(`no component ${name}`);
    }

    return connect;
  }

  function checkProps({ name, component, control, props, verify }: {
    name: string;
    component: string;
    control: object;
    props: object;
    verify: () => void;
  }) {
    check({
      name,
      action() {
        const close = open({
          connect: connectorFor(component),
          control,
          props,
          bound: {}
        });
        try {
          flushSync();
          verify();
        } finally {
          close();
        }
      }
    });
  }

  return {
    check,
    connectorFor,
    checkProps,
    count: () => count
  };
}

export type BehaviourKit = ReturnType<typeof createBehaviourKit>;
