import Direct3DApp from "./Direct3DApp.svelte";
import type { ExampleHost } from "#examples/harness/contract.ts";
import { mountControl } from "winui-svelte";

// The Direct3D example: a SwapChainPanel drawn by an HLSL pipeline
// (test/graphics/direct3d.test.ts checks it). Edit solid-shader.ts under the
// dev server and the panel redraws.
export function start(host: ExampleHost) {
  mountControl({
    component: Direct3DApp,
    props: {
      host
    }
  });
}
