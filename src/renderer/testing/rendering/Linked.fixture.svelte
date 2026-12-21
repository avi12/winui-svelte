<script lang="ts">
  // A panel holding toggles shaped as a generated component's element: the
  // link sets isOn, and it and the app's own attachment each record whether
  // the toggle was in the panel by then. The second is in a block the test
  // opens later.
  import { linkedAttributes, placedControl } from "#src/renderer/host/control.js";
  import type { PlacedControl } from "#src/renderer/host/control.js";
  import { FakePanel } from "#src/renderer/testing/fake-controls.js";
  import type { FakeToggle } from "#src/renderer/testing/fake-controls.js";
  import { createAttachmentKey } from "svelte/attachments";

  interface Seen {
    moment: string;
    isPlaced: boolean;
    isOn: boolean;
  }

  interface Props {
    record: (seen: Seen) => void;
    isShown: boolean;
  }

  const { record, isShown }: Props = $props();

  function recordAt(moment: string) {
    return (placed: PlacedControl<FakeToggle>) => {
      const parent = placed.parent();
      record({
        moment,
        isPlaced: parent instanceof FakePanel && parent.children.items.includes(placed.control),
        isOn: placed.control.isOn
      });
    };
  }

  const link = placedControl((placed: PlacedControl<FakeToggle>) => {
    recordAt("link")(placed);
    placed.control.isOn = true;
  });
  const appAttachments = { [createAttachmentKey()]: placedControl(recordAt("app")) };
</script>

<fake-panel>
  <fake-toggle {...linkedAttributes({ props: appAttachments, link })}></fake-toggle>
  {#if isShown}
    <fake-toggle {...linkedAttributes({ props: appAttachments, link })}></fake-toggle>
  {/if}
</fake-panel>
