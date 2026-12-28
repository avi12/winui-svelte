/** Whether the offset is inside the range or at either edge of it. */
export function isOffsetIn({ start, end, offset }: { start: number; end: number; offset: number }) {
  return start <= offset && offset <= end;
}
