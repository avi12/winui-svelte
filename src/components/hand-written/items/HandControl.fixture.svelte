<script lang="ts">
  // An app that gives a list another `oncontrol` for control-prop.test.ts.
  import { handControl } from "./control-prop.svelte.ts";
  import { untrack } from "svelte";

  const { log, expose }: {
    log: string[];
    expose: (change: () => void) => void;
  } = $props();
  let version = $state(1);

  const given = {
    get oncontrol() {
      const now = version;
      return (control: string) => {
        log.push(`${control} ${now}`);
        return () => {
          log.push(`end ${now}`);
        };
      };
    }
  };
  // As a list links its control: what that reads is not to link it again
  $effect(() => untrack(() => handControl({
    props: given,
    control: "list"
  })));
  $effect(() => expose(() => {
    version += 1;
  }));
</script>
