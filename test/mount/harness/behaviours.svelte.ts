import { createBehaviourKit } from "#test/mount/harness/behaviour-kit.ts";
import { checkBindingBehaviours } from "#test/mount/harness/behaviours-binding.svelte.ts";
import { checkValueBehaviours } from "#test/mount/harness/behaviours-values.svelte.ts";
import { checkCssEffects } from "#test/css/css-effects-behaviours.ts";
import { checkCssPrecedence } from "#test/css/css-precedence-behaviours.ts";
import type { Failure } from "#test/mount/mount-report.ts";
import { checkXamlBehaviours } from "#test/components/xaml-behaviours.svelte.ts";
import { checkPathData } from "#test/components/path-data-behaviours.ts";
import type { Connect } from "#test/mount/harness/connectors.ts";

export function checkBehaviours(options: {
  connectors: Map<string, Connect>;
  failures: Failure[];
}) {
  const kit = createBehaviourKit(options);
  checkBindingBehaviours(kit);
  checkValueBehaviours(kit);
  const { check, checkProps } = kit;
  checkXamlBehaviours({
    check,
    checkProps
  });
  checkCssEffects({ check });
  checkCssPrecedence({ check });
  checkPathData({ check });
  return kit.count();
}
