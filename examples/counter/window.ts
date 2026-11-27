import { MessagePort, workerData } from "node:worker_threads";
import { registerSvelte } from "winui-svelte/testing";
import { runOnUiThread } from "winui-svelte/thread";
import { z } from "zod";

// The counter example's UI thread: the package's window start around its state
// layer. The host's messages come in through a MessagePort, by its own events,
// and no code here calls flushSync.

const workerDataSchema = z.object({ port: z.instanceof(MessagePort) });

function portFrom(data: object) {
  const parsed = workerDataSchema.safeParse(data);
  if (!parsed.success) {
    throw new Error("the host passed no port");
  }

  return parsed.data.port;
}

await runOnUiThread(async () => {
  // .svelte files run from source, through Node's own loader.
  registerSvelte();
  // The raw tags App.svelte and HostButtons.svelte use name these classes.
  const { registerControls } = await import("winui-svelte");
  registerControls({
    ...await import("winui-svelte/bindings/microsoft/ui/xaml/controls/Button"),
    ...await import("winui-svelte/bindings/microsoft/ui/xaml/controls/StackPanel"),
    ...await import("winui-svelte/bindings/microsoft/ui/xaml/controls/TextBlock")
  });
  const { createWindow, runWindow } = await import("winui-svelte/window");
  const { createHostChannel, createMessagePortTransport } = await import("winui-svelte/state");
  const { default: appComponent } = await import("./App.svelte");
  const port = portFrom(workerData);
  await runWindow({
    onStart() {
      const channel = createHostChannel({
        transport: createMessagePortTransport({ port })
      });
      createWindow({
        component: appComponent,
        props: {
          channel
        },
        title: "counter-example",
        isBackground: true
      });
    }
  });
});
