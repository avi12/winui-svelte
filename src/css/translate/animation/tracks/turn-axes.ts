/** The axes `rotate3d()` may name in a keyframe, by its three numbers, with the component each turns and which way. */
export const AXES: ReadonlyMap<string, {
  readonly component: string;
  readonly sign: number;
}> = new Map(
  ([["1,0,0", "RotationX"], ["0,1,0", "RotationY"], ["0,0,1", "Rotation"]] as const).flatMap(([axis, component]) => [1, -1].map(sign => [axis.replace("1", String(sign)), {
    component,
    sign
  }] as const))
);
