import { createTreeRenderer } from "#src/renderer/tree/tree.js";

const { IntersectionObserver, installObservers } = await import("#src/web-apis/events/observers.js");

const WINDOW_WIDTH = 800;

export const WINDOW_HEIGHT = 600;

export const SCALE = 1.5;

export const SQUARE = 100;

export const HALF = 0.5;

/**
 *
 */
export class FakeControl {
  actualWidth = 0;
  actualHeight = 0;
  origin = {
    x: 0,
    y: 0
  };
  readonly xamlRoot = {
    rasterizationScale: SCALE,
    size: {
      width: WINDOW_WIDTH,
      height: WINDOW_HEIGHT
    },
    onChanged: (listener: () => void) => {
      this.rootListeners.add(listener);
      return () => this.rootListeners.delete(listener);
    }
  };
  private readonly sizeListeners = new Set<() => void>();
  private readonly rootListeners = new Set<() => void>();
  private readonly viewportListeners = new Set<(sender: unknown, args: {
    effectiveViewport: {
      x: number;
      y: number;
      width: number;
      height: number;
    };
  }) => void>();

  onSizeChanged(listener: () => void) {
    this.sizeListeners.add(listener);
    return () => this.sizeListeners.delete(listener);
  }

  onEffectiveViewportChanged(listener: (sender: unknown, args: {
    effectiveViewport: {
      x: number;
      y: number;
      width: number;
      height: number;
    };
  }) => void) {
    this.viewportListeners.add(listener);
    return () => this.viewportListeners.delete(listener);
  }

  transformToVisual() {
    return {
      transformBounds: (rect: {
        x: number;
        y: number;
        width: number;
        height: number;
      }) => ({
        ...rect,
        x: rect.x + this.origin.x,
        y: rect.y + this.origin.y
      })
    };
  }

  place({ x, y, width, height }: {
    x: number;
    y: number;
    width: number;
    height: number;
  }) {
    this.origin = {
      x,
      y
    };
    this.actualWidth = width;
    this.actualHeight = height;
    for (const listener of this.sizeListeners) {
      listener();
    }
  }

  clipTo(effectiveViewport: {
    x: number;
    y: number;
    width: number;
    height: number;
  }) {
    for (const listener of this.viewportListeners) {
      listener(this, { effectiveViewport });
    }
  }

  get listenerCount() {
    return this.sizeListeners.size + this.viewportListeners.size + this.rootListeners.size;
  }
}

/**
 *
 */
export function element(control: FakeControl) {
  return {
    native: {
      control
    }
  };
}

/**
 *
 */
export function install() {
  const queue: (() => void)[] = [];
  const uninstall = installObservers({ schedule: work => queue.push(work) });
  return {
    uninstall,
    run() {
      for (const work of queue.splice(0)) {
        work();
      }
    }
  };
}

/**
 *
 */
export function createTree() {
  return createTreeRenderer<object>({
    create: () => ({}),
    setAttribute() {},
    removeAttribute() {},
    childrenChanged() {},
    fragmentChanged() {},
    removed() {},
    listen: () => null
  });
}

function createTimer() {
  let time = 0;
  const waits = new Set<{
    at: number;
    work: () => void;
  }>();
  return {
    waits,
    now: () => time,
    after({ milliseconds, work }: {
      milliseconds: number;
      work: () => void;
    }) {
      const wait = {
        at: time + milliseconds,
        work
      };
      waits.add(wait);
      return () => {
        waits.delete(wait);
      };
    },
    advance(milliseconds: number) {
      time += milliseconds;
      for (const wait of waits) {
        const isDue = wait.at <= time;
        if (isDue) {
          waits.delete(wait);
          wait.work();
        }
      }
    }
  };
}

/**
 *
 */
export function observeDelayed() {
  const timer = createTimer();
  const queue: (() => void)[] = [];
  const uninstall = installObservers({
    schedule: work => queue.push(work),
    timer
  });
  const control = new FakeControl();
  control.place({
    x: 0,
    y: 0,
    width: SQUARE,
    height: SQUARE
  });
  const seen: boolean[] = [];
  const observer = new IntersectionObserver(entries => seen.push(...entries.map(entry => entry.isIntersecting)), {
    delay: DELAY
  });
  const target = element(control);
  observer.observe(target);
  for (const work of queue.splice(0)) {
    work();
  }

  function moveTo(y: number) {
    control.place({
      x: 0,
      y,
      width: SQUARE,
      height: SQUARE
    });
  }

  return {
    timer,
    control,
    observer,
    target,
    seen,
    moveTo,
    uninstall
  };
}

export const DELAY = 100;
