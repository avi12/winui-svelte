import type { PresenceNode } from "#src/renderer/host/animation/presence.js";
import type { AnimationClock } from "#src/renderer/host/animation/frame-clock.js";
import type { EffectTiming, EffectTimingInput } from "#src/renderer/host/animation/animation-timing.js";
import type { CompositeOperation, IterationCompositeOperation } from "#src/renderer/host/values/composite.js";
import type { Pose, PoseValue, Vector } from "#src/renderer/host/animation/keyframes.js";
import type { NativeValue } from "#src/winrt/native-value.js";
import { isRecord, read } from "#src/renderer/host/values/reflect.js";

// The Web Animations a stock Svelte asks its elements for, on WinUI's
// controls. Svelte's `transition:`, `in:`, `out:` and `animate:` call
// `element.animate(keyframes, options)` and read `getComputedStyle`,
// `getBoundingClientRect` and `inert`; its `tweened`, `spring` and
// `tick` loops ask for `requestAnimationFrame`. `enableElementAnimation`
// gives the tree's elements and the global scope those, over the control's
// Opacity, Translation, Scale, Rotation, size, margin, padding, border and
// stroke dashes, stepped on a clock (a dispatcher timer in a window), or, for
// an animation of only opacity, translate, scale and rotate that the
// composition thread can follow exactly (composition-motion.ts), run there,
// where a busy UI thread cannot stall it. A transition's `tick` (code that
// runs every frame, such as `typewriter`) is JavaScript and stays on the UI
// thread's clock. The
// transition functions (fade, fly, slide, scale, draw, crossfade, flip or
// your own) and their timing are Svelte's own: this is only what they draw
// on. The Vite plugin calls it from a component that uses them, so an app
// that does not never bundles any of it.

export const NO_TRANSFORM = "none";

/** The states of an animation. */
export const PlayState = {
  IDLE: "idle",
  RUNNING: "running",
  PAUSED: "paused",
  FINISHED: "finished"
} as const;

/** One of the values of `PlayState`. */
export type PlayState = typeof PlayState[keyof typeof PlayState];

/** What `enableElementAnimation` can be told. */
export interface ElementAnimationOptions {
  /** Default: the UI thread's dispatcher timer, about every 16 milliseconds. */
  clock?: AnimationClock;

  /** Runs after each frame; default: Svelte's flush, for state a transition's `tick` changed. */
  onFrame?: () => void;

  /** Hears of the keyframe properties WinUI cannot animate, once for each; default: console.warn. */
  warn?: (message: string) => void;

  /**
   * Whether the user asked for reduced motion, which makes every animation of
   * an element without the `winui-motion-always` class skip to its end; default:
   * Windows' animation effects are off.
   */
  isMotionReduced?: () => boolean;

  /** Makes the value a shape's `strokeDashArray` takes from lengths; default: a `DoubleCollection`. */
  createDashes?: (lengths: number[]) => object;

  /**
   * Draws a control through a blur of that standard deviation, or with none for null: what a
   * `filter: blur()` keyframe (Svelte's `blur` transition) asks. Default: the one
   * `provideElementBlur` was given (`winui-svelte/element-effects`), else a blur only fades.
   */
  setBlur?: (input: {
    control: object;
    radius: number | null;
  }) => void;
}

/** The function that draws a control through a blur, or with none. */
export type BlurSetter = NonNullable<ElementAnimationOptions["setBlur"]>;

/** What the engine runs on. */
export interface EngineOptions extends Required<Omit<ElementAnimationOptions, "setBlur">> {
  setBlur: BlurSetter | undefined;
}

// What the opt-in modules gave: the engine asks when it animates, so a module that loads after it still counts.
export const provided: { blur: BlurSetter | null } = { blur: null };

/**
 * Tells the animations how to draw a blur, which `winui-svelte/element-effects` does with
 * Composition and Win2D: with it, `filter: blur()` keyframes (Svelte's `blur`) blur the control.
 */
export function provideElementBlur(setBlur: BlurSetter) {
  provided.blur = setBlur;
}

/**
 * The animation `element.animate()` gives back: a clock-driven handle over the
 * control's properties. `winui-svelte/web-apis/animations` wraps it in the web's
 * `Animation`.
 */
export interface ElementAnimationHandle {
  onfinish: (() => void) | null;
  oncancel: (() => void) | null;
  readonly playState: PlayState;
  currentTime: number | null;
  playbackRate: number;
  readonly timing: EffectTiming;
  play(): void;
  pause(): void;
  finish(): void;
  cancel(): void;
  reverse(): void;
  updateTiming(input: EffectTimingInput): void;
  /** How its keyframes join what is underneath, for those that do not say. */
  composite: CompositeOperation;
  /** Whether each iteration builds on the ones before it. */
  iterationComposite: IterationCompositeOperation;
}

/** What `animate()` takes besides the keyframes. */
export interface AnimateOptions extends EffectTimingInput {
  /** Default `replace`. */
  readonly composite?: CompositeOperation;
  /** Default `replace`. */
  readonly iterationComposite?: IterationCompositeOperation;
}

interface Point {
  x: number;
  y: number;
}

/** The part of a control that animation writes. */
export interface MotionControl {
  opacity: number;
  centerPoint: Vector;
  isHitTestVisible: boolean;
  readonly actualSize: Point;
}

/** An element that can be animated. */
export interface MotionNode {
  readonly name: string;
  readonly native: { readonly control: object | null };
  readonly parent: PresenceNode | null;
}

/** What a field is read from and written to. */
export interface Target {
  readonly control: MotionControl;
  readonly createDashes: (lengths: number[]) => object;
  readonly setBlur: BlurSetter;
}

// How a field is read from a control, and written back to it.
/** Reads and writes one animated field. */
export interface FieldAccess {
  read(control: MotionControl): PoseValue | undefined;
  write(options: {
    target: Target;
    value: PoseValue;
  }): void;
}

/** One animation's contribution to an element. */
export interface Layer {
  readonly fields: ReadonlySet<string>;
  // Null for a layer that holds a pose still (a leaving element's margin) and is no animation.
  readonly animation: ElementAnimationHandle | null;
  // Its place among the element's layers: the order it was made in.
  readonly order: number;
  // What it shows now over the values underneath it.
  sample(underlying: Pose): Pose;
}

/** What is animating on one element. */
export interface MotionState {
  readonly node: MotionNode;
  readonly createDashes: (lengths: number[]) => object;
  readonly setBlur: BlurSetter;
  // In the order the animations were made: a later one replaces, or adds to, an earlier one.
  readonly layers: Layer[];
  // What the control held before the first animation of each field began.
  base: Pose;
  // The fields the composition thread animates now, which the UI thread leaves
  // alone, each with what hands it back to the UI thread.
  readonly composed: Map<string, () => void>;
  baseCenter: Vector | null;
  isInert: boolean;
  isHitTestVisibleBefore: boolean;
  // The margin that gives a leaving element's room back to its panel, while it leaves.
  flowLayer: Layer | null;
  // What `style.position` was last set to, which Svelte's `animate:` uses to take an element out of the flow.
  stylePosition: string;
}

/** Whether a value is a control that can be animated. */
export function isMotionControl(value: NativeValue): value is MotionControl {
  return isRecord(value) && typeof read(value, "opacity") === "number" && read(value, "actualSize") !== undefined;
}

/** Whether a value is an element that can be animated. */
export function isMotionNode(value: NativeValue): value is MotionNode {
  return isRecord(value) && isRecord(read(value, "native"));
}

/** Whether a value can be called. */
export function isCallable(value: NativeValue): value is (...values: NativeValue[]) => NativeValue {
  return typeof value === "function";
}

/** Whether a value is a vector. */
export function isVector(value: NativeValue): value is Vector {
  return isRecord(value) && typeof value["x"] === "number" && typeof value["y"] === "number" && typeof value["z"] === "number";
}

// Entries of a pose filtered by field are a pose; fromEntries loses that.
/** Whether a value is a pose. */
export function isPose(_value: object): _value is Pose {
  return true;
}
