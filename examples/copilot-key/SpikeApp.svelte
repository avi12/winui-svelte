<script lang="ts">
  import type { SpikeLine } from "./spike-log.ts";
  import { SpikeWindow } from "./spike-log.ts";
  import type { Spike } from "./spike.svelte.ts";
  import { COPILOT_KEY_MESSAGE, CopilotKeyTrigger } from "#src/app/copilot-key/copilot-key.js";
  import { spawn } from "node:child_process";
  import { Button, InfoBar, ScrollViewer, StackPanel, TextBlock } from "winui-svelte/components";

  const SETTINGS_PAGE = "ms-settings:personalization-textinput-copilot-hardwarekey";
  const HEXADECIMAL = 16;
  const NAMES = new Map<number, string>([
    [CopilotKeyTrigger.TAP, "press"],
    [CopilotKeyTrigger.HOLD_START, "hold"],
    [CopilotKeyTrigger.HOLD_STOP, "release"]
  ]);

  interface Props {
    spike: Spike;
  }

  const { spike }: Props = $props();
  const choice = $derived.by(() => {
    if (spike.isChosen) {
      return "Done: the key starts this app";
    }

    return "Waiting: the key does not start this app yet";
  });
  const previous = $derived(spike.previousAppId === "" ? "what it was before" : spike.previousAppId);

  function openSettings() {
    spawn("explorer.exe", [SETTINGS_PAGE], { stdio: "ignore" }).unref();
  }

  function textOf({ entry }: SpikeLine) {
    if (entry.kind === "key") {
      return `KEY: ${NAMES.get(entry.parameter) ?? entry.parameter}, ${entry.route} to ${entry.window} (InSendMessage: ${entry.isInSendMessage})`;
    }

    if (entry.kind === "link") {
      return `LINK: Windows started a process with ${entry.link}`;
    }

    if (entry.kind === "choice") {
      return entry.isSpike ? "the Copilot key now starts this app" : `the Copilot key starts ${entry.appId || "nothing it names"}`;
    }

    if (entry.kind === "other") {
      return `other message 0x${entry.id.toString(HEXADECIMAL)}, ${entry.route} to ${entry.window}`;
    }

    return entry.kind === "started" ? `started on Windows ${entry.windows} as ${entry.appId}` : entry.text;
  }
</script>

<ScrollViewer>
  <StackPanel class="page">
    <TextBlock class="heading">Does Windows post or send the Copilot key?</TextBlock>
    <TextBlock class="step">1. Open the Copilot key's page in Settings, pick Custom, then pick "Copilot key spike"</TextBlock>
    <Button onclick={openSettings}>Open Settings</Button>
    <TextBlock class="note">
      If it is not in the list, Windows wants a signed package: close this window and run the script again with --thumbprint
    </TextBlock>
    <TextBlock class="step">{choice}</TextBlock>
    <TextBlock class="step">2. Press the Copilot key (or Windows + C) once and let go</TextBlock>
    <TextBlock class="step">3. Hold it for two seconds and let go</TextBlock>
    <TextBlock class="step">
      4. If no line below starts with KEY, press this button and do steps 2 and 3 again
    </TextBlock>
    <Button isEnabled={spike.listening === SpikeWindow.HIDDEN} onclick={spike.listenHere}>Try this window instead</Button>
    <TextBlock class="step">5. In Settings, set the key back to {previous}, then close this window</TextBlock>
    <InfoBar isClosable={false} isOpen message={spike.verdict} title="So far" />
    <TextBlock class="note">
      Waiting for message 0x{COPILOT_KEY_MESSAGE.toString(HEXADECIMAL)} in {spike.listening}
    </TextBlock>
    {#each spike.lines.toReversed() as line, i (spike.lines.length - i)}
      <TextBlock class="line">{line.time.slice(11, 23)} {textOf(line)}</TextBlock>
    {/each}
  </StackPanel>
</ScrollViewer>

<style>
  .page {
    gap: 8px;
    padding: 24px;
  }

  .heading {
    font-size: 24px;
    font-weight: 600;
  }

  .step {
    font-size: 16px;
    text-wrap: wrap;
  }

  .note {
    opacity: 0.7;
    text-wrap: wrap;
  }

  .line {
    font-family: Consolas;
    font-size: 13px;
    text-wrap: wrap;
  }
</style>
