<script lang="ts">
  import { solidShader } from "./solid-shader.ts";
  import type { ExampleHost } from "#examples/harness/contract.ts";
  import { onMount } from "svelte";
  import { SwapChainPanel, Window } from "winui-svelte/components";
  import { createDirect3DContext } from "winui-svelte/direct3d";
  import type { Direct3DContext, RenderPipeline } from "winui-svelte/direct3d";

  const WINDOW_WIDTH = 320;
  const WINDOW_HEIGHT = 240;
  const TRIANGLE_VERTICES = 3;
  const BYTES_PER_PIXEL = 4;

  interface Props {
    // The harness's, handed over once: it never changes.
    host: ExampleHost;
  }

  const { host }: Props = $props();
  let context: Direct3DContext | undefined;
  let pipeline: RenderPipeline | undefined;

  function draw() {
    if (!context || !pipeline) {
      return;
    }

    context.configure();
    context.render({
      draws: [{
        pipeline,
        vertexCount: TRIANGLE_VERTICES
      }]
    });
  }

  onMount(() => {
    host.onCommand(() => {
      draw();
      const frame = context?.readPixels();
      host.report({
        kind: "stats",
        width: frame?.width ?? 0,
        height: frame?.height ?? 0,
        pixel: [...frame?.data.slice(0, BYTES_PER_PIXEL) ?? []]
      });
    });
  });
</script>

<Window height={WINDOW_HEIGHT} title="Direct3D" width={WINDOW_WIDTH}>
  <SwapChainPanel
    {@attach panel => {
      context = createDirect3DContext({ panel });
      pipeline = context.createRenderPipeline({ code: solidShader() });
      draw();
      return () => context?.destroy();
    }}
    onsizechanged={draw}
  />
</Window>
