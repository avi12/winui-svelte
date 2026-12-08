import type { EffectTiming } from "#src/renderer/host/animation/animation-timing.js";
import { type ElementAnimationHandle, PlayState } from "#src/renderer/host/animation/element-animation.js";
import { context, requireContext } from "#src/web-apis/animation/animations/context.js";
import type { KeyframeEffect } from "#src/web-apis/animation/animations/keyframe-effect.js";
import { DomErrorName, domException } from "#src/web-apis/events/dom-exception.js";
import { HandlerEventTarget } from "#src/web-apis/events/event-handlers.js";

let lastOrder = 0;

/** What the `finish` and `cancel` events of an animation carry. */
export class AnimationPlaybackEvent extends Event {
  readonly currentTime: number | null;
  readonly timelineTime: number | null;

  constructor(type: string, init: {
    currentTime?: number | null;
    timelineTime?: number | null;
  } = {}) {
    super(type);
    this.currentTime = init.currentTime ?? null;
    this.timelineTime = init.timelineTime ?? null;
  }
}

/** The values `Animation.playState` takes, with `pending` never: WinUI starts at once. */
export type AnimationPlayState = PlayState;

function abortedError() {
  return domException({
    name: DomErrorName.ABORT,
    message: "The animation was cancelled"
  });
}

/** The web's `Animation` over an element's control: play, pause, finish, cancel, reverse, rate and `finished`. */
export class Animation extends HandlerEventTarget {
  id = "";
  /** Its place in the order the animations were made, which `getAnimations()` lists them in. */
  readonly order = ++lastOrder;
  handle: ElementAnimationHandle | null = null;
  readonly pending = false;
  readonly replaceState = "active";
  private effectValue: KeyframeEffect | null;
  private finishedSettlement = Promise.withResolvers<this>();
  private isFinishedSettled = false;
  private pendingRate = 1;

  constructor(effect: KeyframeEffect | null = null) {
    super();
    this.effectValue = effect;
    effect?.attach(this);
    this.finishedSettlement.promise.catch(() => undefined);
  }

  /** The element the effect acts on. */
  get target() {
    return this.effectValue?.target ?? null;
  }

  /** The effect being played. */
  get effect() {
    return this.effectValue;
  }

  set effect(effect: KeyframeEffect | null) {
    this.release();
    this.effectValue?.attach(null);
    this.effectValue = effect;
    effect?.attach(this);
  }

  /** The document timeline, whose time is the clock the animations step by. */
  get timeline() {
    const { now } = requireContext();
    return {
      get currentTime() {
        return now();
      }
    };
  }

  /** `idle`, `running`, `paused` or `finished`. */
  get playState() {
    return this.handle?.playState ?? PlayState.IDLE;
  }

  /** Milliseconds into the animation, or null when it is idle. */
  get currentTime() {
    return this.handle?.currentTime ?? null;
  }

  set currentTime(time: number | null) {
    const { handle } = this;
    const hasHandle = handle !== null;
    if (hasHandle) {
      handle.currentTime = time;
      this.relist();
    }
  }

  /** The timeline time the animation started at, or null when it is idle or paused. */
  get startTime() {
    const isRunning = this.playState === PlayState.RUNNING || this.playState === PlayState.FINISHED;
    const time = this.currentTime;
    const isStarted = isRunning && time !== null;
    return isStarted ? requireContext().now() - time / this.playbackRate : null;
  }

  /** How fast it plays; negative plays backwards. */
  get playbackRate() {
    return this.handle?.playbackRate ?? this.pendingRate;
  }

  set playbackRate(rate: number) {
    this.pendingRate = rate;

    const { handle } = this;
    const hasHandle = handle !== null;
    if (hasHandle) {
      handle.playbackRate = rate;
      this.relist();
    }
  }

  /** Resolved at once: nothing waits for WinUI to be ready to play. */
  get ready() {
    return Promise.resolve(this);
  }

  /** Resolves when it reaches the end (or the start, backwards); rejects with an `AbortError` when cancelled. */
  get finished() {
    return this.finishedSettlement.promise;
  }

  /** Starts or resumes; from the end it starts over. */
  play() {
    const hasTarget = this.effectValue?.target != null;
    if (!hasTarget) {
      return;
    }

    this.renewFinished();
    const handle = this.ensureHandle();
    handle.playbackRate = this.pendingRate;
    handle.play();
    this.relist();
  }

  /** Holds it where it is. */
  pause() {
    this.ensureHandle().pause();
    this.relist();
  }

  /** Jumps to the end (or the start, backwards) and finishes. */
  finish() {
    this.ensureHandle().finish();
  }

  /** Stops it, takes its effect off the element and rejects `finished`. */
  cancel() {
    this.handle?.cancel();
  }

  /** Plays the other way from where it is. */
  reverse() {
    this.playbackRate = -this.playbackRate;
    this.play();
  }

  /** Sets the playback rate, as `playbackRate` does. */
  updatePlaybackRate(rate: number) {
    this.playbackRate = rate;
  }

  /** A no-op: the animation is not removed when other animations cover it. */
  persist() {}

  /** Called by the effect when its timing changes. */
  retime(timing: EffectTiming) {
    this.handle?.updateTiming(timing);
    this.relist();
  }

  /** Called by the effect when its `composite` or `iterationComposite` changes. */
  recomposite() {
    const { handle, effectValue } = this;
    const isShown = handle !== null && effectValue !== null;
    if (isShown) {
      handle.iterationComposite = effectValue.iterationComposite;
      handle.composite = effectValue.composite;
    }
  }

  private relist() {
    context?.animations.update(this);
  }

  private release() {
    const { handle } = this;
    const isIdle = handle === null;
    if (isIdle) {
      return;
    }

    handle.onfinish = null;
    handle.oncancel = null;
    handle.cancel();
    this.handle = null;
    this.relist();
  }

  private ensureHandle() {
    const existing = this.handle;
    const isMade = existing !== null;
    if (isMade) {
      return existing;
    }

    const effect = this.effectValue;
    const target = effect?.target;
    const isUnplayable = effect === null || target == null;
    if (isUnplayable) {
      throw domException({
        name: DomErrorName.INVALID_STATE,
        message: "The animation has no effect on an element"
      });
    }

    const handle = requireContext().nativeAnimate.call(target, effect.getKeyframes(), {
      ...effect.getTiming(),
      composite: effect.composite,
      iterationComposite: effect.iterationComposite
    });
    handle.onfinish = () => this.settleFinished();
    handle.oncancel = () => this.settleCancelled();
    this.handle = handle;
    this.relist();
    return handle;
  }

  private renewFinished() {
    if (this.isFinishedSettled) {
      this.finishedSettlement = Promise.withResolvers<this>();
      this.finishedSettlement.promise.catch(() => undefined);
      this.isFinishedSettled = false;
    }
  }

  private settleFinished() {
    this.isFinishedSettled = true;
    this.finishedSettlement.resolve(this);
    this.relist();
    this.dispatchEvent(
      new AnimationPlaybackEvent("finish", {
        currentTime: this.currentTime,
        timelineTime: requireContext().now()
      })
    );
  }

  private settleCancelled() {
    this.relist();

    if (!this.isFinishedSettled) {
      this.finishedSettlement.reject(abortedError());
    }

    this.isFinishedSettled = true;
    this.dispatchEvent(
      new AnimationPlaybackEvent("cancel", {
        timelineTime: requireContext().now()
      })
    );
  }

  /** The `onfinish` handler property. */
  get onfinish() {
    return this.getHandler("finish");
  }

  set onfinish(handler: EventListener | null) {
    this.setHandler({
      type: "finish",
      handler
    });
  }

  /** The `oncancel` handler property. */
  get oncancel() {
    return this.getHandler("cancel");
  }

  set oncancel(handler: EventListener | null) {
    this.setHandler({
      type: "cancel",
      handler
    });
  }
}
