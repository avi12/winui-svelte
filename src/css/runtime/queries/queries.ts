import { containerKey, ContainerKind, ContainerWatch } from "./containers.ts";
import type { ElementEnvironment } from "./environment.ts";
import type { CssNative } from "#src/css/runtime/runtime.js";
import { environmentOf } from "#src/css/runtime/runtime.js";
import { mediaMatches } from "#src/css/parse/conditions/media.js";
import type { MediaCondition, Viewport } from "#src/css/parse/conditions/media.js";
import type { Rule } from "#src/css/translate/types.js";

/**
 * What decides, for one element, whether a rule applies beyond its state: the
 * window's size (`@media`), a container's size or scroll state (`@container`)
 * and whether the element has loaded yet (`@starting-style`). It lives apart
 * from the runtime so a window whose sheets use none of these carries none of
 * it.
 */
export class ElementQueries {
  private readonly control: object;
  private readonly native: CssNative;
  private readonly refresh: () => void;
  private viewport: Viewport | null = null;
  private unwatchViewport: (() => void) | null = null;
  private unwatchSettle: (() => void) | null = null;
  private containers: ContainerWatch | null = null;
  private environment: ElementEnvironment | null = null;

  /** Whether the element has loaded, which ends the styling its `@starting-style` rules give. */
  isSettled = false;

  constructor({ control, native, refresh }: {
    control: object;
    native: CssNative;
    refresh: () => void;
  }) {
    this.control = control;
    this.native = native;
    this.refresh = refresh;
  }

  /** Listens to exactly what the candidate rules ask about. */
  sync(candidates: readonly Rule[]) {
    this.watchSettling(candidates.some(rule => rule.startingStyle === true));
    const queries = candidates.flatMap(rule => rule.media ?? []);
    this.syncViewport(queries.some(query => query.container === undefined));
    const containerKeys = queries.flatMap(({ container, stuck }) => container === undefined ? [] : [
      containerKey({
        kind: stuck === undefined ? ContainerKind.SIZE : ContainerKind.SCROLL_STATE,
        name: container
      })
    ]);
    this.syncContainers(new Set(containerKeys));
    this.syncEnvironment(new Set(queries.flatMap(query => query.container === undefined ? query.query ?? [] : [])));
  }

  /** Whether the rule's query holds now. */
  isMediaActive(rule: Rule) {
    const { media } = rule;
    const isUnconditional = media === undefined;
    if (isUnconditional) {
      return true;
    }

    const { container, stuck } = media;
    const isScrollState = container !== undefined && stuck !== undefined;
    if (isScrollState) {
      return this.containers?.isStuckAt({
        name: container,
        edge: stuck
      }) === true;
    }

    const isSizeMatching = mediaMatches({
      media,
      viewport: this.viewportFor(media)
    });
    const { query } = media;
    return isSizeMatching && (query === undefined || this.environment?.matches(query) === true);
  }

  /** Stops listening. */
  dispose() {
    this.unwatchViewport?.();
    this.unwatchSettle?.();
    this.containers?.dispose();
    this.environment?.dispose();
  }

  // The @starting-style rules style the element until it is loaded: the second style
  // is a change of properties, which a `transition` animates. An element with no such
  // rule has nothing to settle.
  private watchSettling(hasStartingRules: boolean) {
    const isDone = this.isSettled || this.unwatchSettle !== null;
    if (isDone) {
      return;
    }

    if (!hasStartingRules) {
      this.isSettled = true;
      return;
    }

    const settle = () => {
      this.unwatchSettle?.();
      this.unwatchSettle = null;
      this.isSettled = true;
      this.refresh();
    };
    const isLoaded = this.native.read({
      control: this.control,
      property: "isLoaded"
    }) === true;
    this.unwatchSettle = this.native.subscribe(this.control, "Loaded", settle) ?? (() => undefined);

    if (isLoaded) {
      queueMicrotask(settle);
    }
  }

  // The size a query is about: the window's, or the nearest container's (of its name).
  private viewportFor(media: MediaCondition) {
    const { container } = media;
    return container === undefined ? this.viewport : this.containers?.sizeOf(container) ?? null;
  }

  // Listens to what the @media terms beyond the size ask about.
  private syncEnvironment(queries: ReadonlySet<string>) {
    const isUnneeded = queries.size === 0 && this.environment === null;
    if (isUnneeded) {
      return;
    }

    this.environment ??= environmentOf({
      control: this.control,
      native: this.native,
      refresh: this.refresh,
      viewport: () => this.viewport
    });
    this.environment?.sync(queries);
  }

  // Listens to the containers the matching @container rules ask about.
  private syncContainers(keys: ReadonlySet<string>) {
    const isUnneeded = keys.size === 0 && this.containers === null;
    if (isUnneeded) {
      return;
    }

    this.containers ??= new ContainerWatch({
      control: this.control,
      native: this.native,
      refresh: this.refresh
    });
    this.containers.sync(keys);
  }

  // Listens to the window's size exactly while some matching rule is under an @media.
  private syncViewport(isNeeded: boolean) {
    const isWatching = this.unwatchViewport !== null;
    if (!isNeeded) {
      this.unwatchViewport?.();
      this.unwatchViewport = null;
      this.viewport = null;
      return;
    }

    if (!isWatching) {
      this.unwatchViewport = this.native.watchViewport(this.control, () => {
        this.viewport = this.native.viewportOf(this.control);
        this.refresh();
      });
    }

    this.viewport = this.native.viewportOf(this.control);
  }
}
