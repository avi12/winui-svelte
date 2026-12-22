import { createDirect3DContext } from "./context.ts";
import { VertexFormat } from "./direct3d-types.ts";
import { startSwapHarness } from "#test/support/swap-harness.ts";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";

// Direct3D off screen: no panel and no window, drawn with the software adapter
// and proved by the pixels read back. Skipped where the addon was not built
// (bun run build:direct3d).

const ADDON = path.join(import.meta.dirname, "..", "..", "direct3d-native", `winui-svelte-direct3d.win32-${process.arch}-msvc.node`);
const options = { skip: !existsSync(ADDON) };

const SIZE = 8;
const BYTES_PER_PIXEL = 4;
const RED = [255, 0, 0, 255];
const GREEN = [0, 255, 0, 255];
const BLUE = [0, 0, 255, 255];

// A triangle that covers the whole surface, in the color of the uniform
const SOLID = `
cbuffer Uniforms : register(b0) { float4 color; };
float4 vs_main(uint id : SV_VertexID) : SV_Position {
  return float4(float2((id << 1) & 2, id & 2) * float2(2, -2) + float2(-1, 1), 0, 1);
}
float4 ps_main() : SV_Target { return color; }
`;

function create() {
  return createDirect3DContext({
    width: SIZE,
    height: SIZE,
    forceFallbackAdapter: true
  });
}

function pixelAt({ context, x, y }: {
  context: ReturnType<typeof create>;
  x: number;
  y: number;
}) {
  const { data, width } = context.readPixels();
  const start = (y * width + x) * BYTES_PER_PIXEL;
  return Array.from(data.slice(start, start + BYTES_PER_PIXEL));
}

const corner = {
  x: 0,
  y: 0
};

test("a frame clears, draws with uniforms and survives a resize", options, () => {
  const context = create();
  context.render({ clearValue: [0, 0, 1, 1] });
  assert.deepEqual(
    pixelAt({
    context,
    ...corner
  }), BLUE
  );

  const pipeline = context.createRenderPipeline({ code: SOLID });
  context.render({
    draws: [{
      pipeline,
      vertexCount: 3,
      uniforms: new Float32Array([1, 0, 0, 1])
    }]
  });
  assert.deepEqual(
    pixelAt({
    context,
    ...corner
  }), RED
  );

  context.configure({
    width: SIZE,
    height: SIZE,
    scale: 2
  });
  context.render({ clearValue: [0, 1, 0, 1] });
  assert.equal(context.readPixels().data.length, (SIZE * 2) ** 2 * BYTES_PER_PIXEL);
  assert.deepEqual(
    pixelAt({
    context,
    x: SIZE,
    y: SIZE
  }), GREEN
  );
  context.destroy();
  assert.throws(() => context.render({}), /destroyed/u);
});

test("vertex attributes reach the shader, and mistakes are reported", options, () => {
  const context = create();
  const pipeline = context.createRenderPipeline({
    code: `
struct Vertex { float4 position : SV_Position; float4 color : COLOR; };
Vertex vs_main(float2 position : ATTRIB0, float3 color : ATTRIB1) {
  Vertex vertex = { float4(position, 0, 1), float4(color, 1) };
  return vertex;
}
float4 ps_main(Vertex vertex) : SV_Target { return vertex.color; }
`,
    vertex: {
       attributes: [VertexFormat.FLOAT32X2, VertexFormat.FLOAT32X3] 
    }
  });
  context.render({
    clearValue: [0, 0, 1, 1],
    draws: [{
      pipeline,
      vertexCount: 3,
      // Covers the left half only
      vertices: new Float32Array([-1, 3, 0, 1, 0, -1, -3, 0, 1, 0, 0, 0, 0, 1, 0])
    }]
  });
  assert.deepEqual(
    pixelAt({
    context,
    x: 1,
    y: SIZE / 2
  }), GREEN
  );
  assert.deepEqual(
    pixelAt({
    context,
    x: SIZE - 1,
    y: SIZE / 2
  }), BLUE
  );
  assert.throws(() => context.render({
    draws: [{
      pipeline,
      vertexCount: 3
    }]
  }), /takes vertices/u);
  assert.throws(() => context.createRenderPipeline({ code: "float4 vs_main() : SV_Position { return nope; }" }), /nope/u);
  context.destroy();
});

test("an edited shader module is swapped in and draws on the same context", options, async () => {
  const harness = await startSwapHarness("direct3d");
  const context = create();
  const moduleOf = (color: string) => `export function code() { return ${JSON.stringify(SOLID.replace("return color;", `return float4(${color});`))}; }`;
  try {
    const file = harness.write({
      name: "shader.ts",
      code: moduleOf("1, 0, 0, 1")
    });
    async function drawn() {
      const { code } = await harness.runner.import(file);
      const pipeline = context.createRenderPipeline({ code: code() });
      context.render({
        draws: [{
          pipeline,
          vertexCount: 3
        }]
      });
      return pixelAt({
        context,
        ...corner
      });
    }

    assert.deepEqual(await drawn(), RED);
    await harness.settle();
    await harness.edit({
      file,
      code: moduleOf("0, 1, 0, 1")
    });
    assert.deepEqual(await drawn(), GREEN);
  } finally {
    context.destroy();
    await harness.close();
  }
});
