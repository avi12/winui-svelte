/** The props of the transitions fixture. */
export interface TransitionsProps {
  isShown: boolean;
  isSliding: boolean;
  isFlying: boolean;
  isScaling: boolean;
  isBlurring: boolean;
  isDrawing: boolean;
  isOnTheLeft: boolean;
  isLogged: boolean;
  isNested: boolean;
  isInner: boolean;
  ids: number[];
  rows: number[];
  log: (event: string) => void;
}
