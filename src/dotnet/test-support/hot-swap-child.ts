// The app of cs-hot-swap.test.ts: `startDev` with real .NET.
import { startDev } from "winui-svelte/dev";
import { armDotnetExit } from "winui-svelte/dotnet/main";

const [, , root = ""] = process.argv;
armDotnetExit();
process.exitCode = await startDev({
  root,
  component: "/App.svelte"
});
