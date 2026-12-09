// A triangle that covers the whole panel, in one color
export function solidShader() {
  return `
float4 vs_main(uint id : SV_VertexID) : SV_Position {
  return float4(float2((id << 1) & 2, id & 2) * float2(2, -2) + float2(-1, 1), 0, 1);
}
float4 ps_main() : SV_Target { return float4(1, 0, 0, 1); }
`;
}
