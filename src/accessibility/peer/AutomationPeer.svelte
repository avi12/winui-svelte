<script lang="ts">
  import type { AutomationPeerProps } from "./automation-peer-props.ts";
  import { AutomationRole } from "./automation-role.ts";
  import HostControl from "#src/dotnet/control/HostControl.svelte";

  const PEER_TYPE = "WinuiSvelte.Dotnet.ScriptElement";
  const VALUE_ARGUMENT = "Value";
  const { name, automationId, role = AutomationRole.CUSTOM, value, oninvoke, onvaluechange, children }: AutomationPeerProps = $props();
</script>

<HostControl
  {children}
  events={{
    Invoked: () => oninvoke?.(),
    ValueRequested: eventArguments => onvaluechange?.(String(eventArguments[VALUE_ARGUMENT]))
  }}
  properties={{
    AccessibleId: automationId ?? "",
    AccessibleName: name,
    AccessibleRole: role,
    AccessibleValue: value ?? null,
    IsInvokable: oninvoke !== undefined,
    IsValueReadOnly: onvaluechange === undefined
  }}
  type={PEER_TYPE}
/>
