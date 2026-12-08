import {
  activeDuration,
  type EffectTiming,
  type EffectTimingInput,
  endTime,
  progressAt,
  resolveTiming
} from "#src/renderer/host/animation/animation-timing.js";
import type { Keyframe } from "#src/renderer/host/animation/keyframes.js";
import {
  CompositeOperation,
  type IterationCompositeOperation,
  readComposite,
  readIterationComposite
} from "#src/renderer/host/values/composite.js";
import type { Animation } from "#src/web-apis/animation/animations/animation.js";
import { type KeyframeInput, normalizeKeyframes } from "#src/web-apis/animation/keyframe-input.js";

/** The options of `new KeyframeEffect(target, keyframes, options)` and `element.animate(keyframes, options)`. */
export interface KeyframeEffectOptions extends EffectTimingInput {
  /** The animation's `id`, which `element.animate` copies. */
  readonly id?: string;
  /** How the keyframes join what is underneath; default `replace`. */
  readonly composite?: CompositeOperation;
  /** Whether each iteration builds on the ones before it; default `replace`. */
  readonly iterationComposite?: IterationCompositeOperation;
}

function timingInputOf(options: number | KeyframeEffectOptions | undefined) {
  return typeof options === "number" ? { duration: options } : options ?? {};
}

/** What \`getComputedTiming()\` adds to the timing. */
export interface ComputedEffectTiming extends EffectTiming {
  readonly endTime: number;
  readonly activeDuration: number;
  readonly localTime: number | null;
  readonly progress: number | null;
}

/** The keyframes and timing of an animation, and the element it acts on: the web's `KeyframeEffect`. */
export class KeyframeEffect {
  target: object | null;
  readonly pseudoElement = null;
  private keyframes: Keyframe[];
  private timing: EffectTiming;
  private owner: Animation | null = null;
  private compositeValue: CompositeOperation;
  private iterationCompositeValue: IterationCompositeOperation;

  constructor(target: object | null, keyframes: KeyframeInput | null, options?: number | KeyframeEffectOptions) {
    this.target = target;
    this.keyframes = normalizeKeyframes(keyframes);
    this.timing = resolveTiming(timingInputOf(options));
    const given = typeof options === "number" ? null : readComposite(options?.composite);
    this.compositeValue = given ?? CompositeOperation.REPLACE;
    this.iterationCompositeValue = readIterationComposite(
      typeof options === "number" ? undefined : options?.iterationComposite
    );
  }

  /** How the keyframes join what is underneath: `replace`, `add` or `accumulate`. */
  get composite() {
    return this.compositeValue;
  }

  set composite(operation: CompositeOperation) {
    this.compositeValue = operation;
    this.owner?.recomposite();
  }

  /** Whether each iteration builds on the ones before it: `replace` or `accumulate`. */
  get iterationComposite() {
    return this.iterationCompositeValue;
  }

  set iterationComposite(operation: IterationCompositeOperation) {
    this.iterationCompositeValue = operation;
    this.owner?.recomposite();
  }

  /** The keyframes, each as a plain object. */
  getKeyframes() {
    return this.keyframes.map(keyframe => ({ ...keyframe }));
  }

  /** Replaces the keyframes; one that is playing keeps the ones it started with. */
  setKeyframes(keyframes: KeyframeInput | null) {
    this.keyframes = normalizeKeyframes(keyframes);
  }

  /** The timing the effect was given, with the web's defaults. */
  getTiming() {
    return this.timing;
  }

  /** The timing and where the animation is in it. */
  getComputedTiming() {
    const localTime = this.owner?.currentTime ?? null;
    return {
      ...this.timing,
      fill: this.timing.fill === "auto" ? "none" : this.timing.fill,
      endTime: endTime(this.timing),
      activeDuration: activeDuration(this.timing),
      localTime,
      progress: localTime === null ? null : progressAt({
        timing: this.timing,
        time: localTime
      })
    } satisfies ComputedEffectTiming;
  }

  /** Changes the timing; what is not given stays. */
  updateTiming(timing: EffectTimingInput = {}) {
    this.timing = resolveTiming({
      ...this.timing,
      ...timing
    });
    this.owner?.retime(this.timing);
  }

  /** Called by the animation that plays this effect. */
  attach(owner: Animation | null) {
    this.owner = owner;
  }
}
