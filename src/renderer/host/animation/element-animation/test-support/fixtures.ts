import { registerControls } from "#src/renderer/host/host.js";
import { registerSvelte } from "#src/vite/runtime/loader.js";
import { fakeControls } from "#src/renderer/testing/fake-controls.js";
import { FakeMotionPanel } from "#src/renderer/testing/fake-controls.js";
import type { TransitionsProps } from "#src/renderer/testing/rendering/transitions-props.js";
import assert from "node:assert/strict";
import { pathToFileURL } from "node:url";

const ANIMATION_MODULE = pathToFileURL(new URL("../../element-animation.ts", import.meta.url).pathname.slice(1)).href;

registerControls(fakeControls);

registerSvelte({ animationRuntime: ANIMATION_MODULE });

const { enableElementAnimation } = await import("#src/renderer/host/animation/element-animation.js");
const { mountControl } = await import("#src/renderer/host/mount.svelte.js");
const { default: Fixture } = await import("#src/renderer/testing/rendering/Transitions.fixture.svelte");

export const FRAME = 16;

// The fixture's transitions run 100 milliseconds.
export const PAST_THE_END = 200;

export const STATIC_PANELS = 5;

const hidden: TransitionsProps = {
  isShown: false,
  isSliding: false,
  isFlying: false,
  isScaling: false,
  isBlurring: false,
  isDrawing: false,
  isOnTheLeft: true,
  isLogged: false,
  isNested: false,
  isInner: true,
  ids: [],
  rows: [],
  log() {}
};

export function createClock() {
  let time = 0;
  let onFrame: (() => void) | null = null;
  return {
    now: () => time,
    every(callback: () => void) {
      onFrame = callback;
      return () => {
        onFrame = null;
      };
    },
    get isRunning() {
      return onFrame !== null;
    },
    advance(milliseconds: number) {
      for (let elapsed = 0; elapsed < milliseconds; elapsed += FRAME) {
        time += FRAME;
        onFrame?.();
      }
    }
  };
}

let isReduced = false;

/** Replaces this module's `isReduced`. */
export function setIsReduced(isNext: boolean) {
  isReduced = isNext;
}

export function mountFixture({ intro: isIntro, blurs, ...overrides }: Partial<TransitionsProps> & {
  intro?: boolean;
  blurs?: (number | null)[];
} = {}) {
  const clock = createClock();
  const warnings: string[] = [];
  const dashes: number[][] = [];
  const disable = enableElementAnimation({
    clock,
    isMotionReduced: () => isReduced,
    warn: message => warnings.push(message),
    createDashes(lengths) {
      dashes.push(lengths);
      return lengths;
    },
    ...blurs === undefined ? {} : {
      setBlur({ radius }) {
        blurs.push(radius);
      }
    }
  });
  const mounted = mountControl<TransitionsProps>({
    component: Fixture,
    props: {
      ...hidden,
      ...overrides
    },
    ...isIntro !== undefined && {
      intro: isIntro
    }
  });
  const root: object = mounted.root;
  assert.ok(root instanceof FakeMotionPanel);
  return {
    clock,
    warnings,
    dashes,
    mounted,
    root,
    finish() {
      mounted.unmount();
      disable();
    }
  };
}

export function staticPanelsOf(panel: FakeMotionPanel) {
  const panels = panel.children.items.filter(item => item instanceof FakeMotionPanel);
  const [list, rows, nesting, left, right] = panels.slice(-STATIC_PANELS);
  assert.ok(list && rows && nesting && left && right);
  return {
    list,
    rows,
    nesting,
    left,
    right
  };
}
