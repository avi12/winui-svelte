import { Asks, containerKey, ContainerWatch } from "./containers.ts";
import { containerStates } from "./container-states.ts";
import { isStuck } from "./scroll-state.ts";
import type { ElementEnvironment } from "./environment.ts";
import type { CssNative } from "#src/css/runtime/runtime.js";
import { environmentOf } from "#src/css/runtime/runtime.js";
import { conditionsIn, isAsking, mediaMatches } from "#src/css/parse/conditions/media.js";
import type { MediaCondition, Viewport } from "#src/css/parse/conditions/media.js";
import type { Rule } from "#src/css/translate/types.js";

const INLINE_CUSTOM = /(?<=^|;)\s*(?<name>--[\w-]+)\s*:(?<value>[^;]*)/gu;

// What a condition asks its container about.
function asksOf({ minWidth, maxWidth, minHeight, maxHeight, stuck, scroll, query }: MediaCondition) {
  const isAboutStuck = stuck !== undefined;
  if (isAboutStuck) {
    return Asks.STUCK;
  }

  const isAboutScroll = scroll !== undefined;
  if (isAboutScroll) {
    return Asks.SCROLL;
  }

  const isSize = query !== undefined || [minWidth, maxWidth, minHeight, maxHeight].some(bound => bound !== null);
  return isSize ? Asks.SIZE : Asks.NAME;
}

// The container a condition watches: none for the window's, nor for a style query, which any element answers.
function keyOf(media: MediaCondition) {
  const { container, style } = media;
  const isWatching = container !== undefined && style === undefined;
  return isWatching ? [containerKey({
    asks: asksOf(media),
    name: container
  })] : [];
}

// The custom properties of a style attribute (`style:--kind={kind}`), which win over the rules'.
function inlineCustoms(text: string | null) {
  return [...(text ?? "").matchAll(INLINE_CUSTOM)].map(({ groups: { name = "", value = "" } = {} }) => [name, value.trim()] as const);
}

function anyOf(answers: readonly (boolean | null)[]) {
  const isHeld = answers.includes(true);
  if (isHeld) {
    return true;
  }

  return answers.includes(null) ? null : false;
}

/**
 * What decides, for one element, whether a rule applies beyond its state: the
 * window's size (`@media`), a container's size, scroll state or custom properties (`@container`)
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
  private styleNames = "";
  private unwatchStyles: (() => void) | null = null;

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

  /** Listens to exactly what the candidate rules ask about, and says which custom properties they and its style attribute give the element. */
  sync({ candidates, inlineText }: {
    candidates: readonly Rule[];
    inlineText: string | null;
  }) {
    this.watchSettling(candidates.some(rule => rule.startingStyle === true));
    const asked = candidates.flatMap(({ media }) => (media === undefined ? [] : conditionsIn(media).filter(isAsking)));
    this.syncViewport(asked.some(({ container }) => container === undefined));
    this.syncContainers(new Set(asked.flatMap(keyOf)));
    this.syncEnvironment(new Set(asked.flatMap(({ query }) => query ?? [])));
    this.syncStyles(new Set(asked.flatMap(({ style }) => style?.name ?? [])));
    this.publishStyles({
      rules: candidates,
      inlineText
    });
  }

  /** Whether the rule's query holds now. */
  isMediaActive({ media }: Rule) {
    return media === undefined || this.holds(media) === true;
  }

  /** Stops listening. */
  dispose() {
    this.unwatchViewport?.();
    this.unwatchSettle?.();
    this.containers?.dispose();
    this.environment?.dispose();
    this.unwatchStyles?.();
    containerStates?.publishStyles({
      control: this.control,
      values: new Map()
    });
  }

  // A condition with the ones inside it: null is unknown (no such container), which `not` leaves unknown.
  private holds(media: MediaCondition) {
    const { every = [], some = [], not } = media;
    const isInnerHeld: boolean | null = not === undefined ? null : this.holds(not);
    const answers: (boolean | null)[] = [
      ...isAsking(media) ? [this.answer(media)] : [],
      ...every.map(item => this.holds(item)),
      ...some.length === 0 ? [] : [anyOf(some.map(item => this.holds(item)))],
      ...not === undefined ? [] : [isInnerHeld === null ? null : !isInnerHeld]
    ];
    const isRefused = answers.includes(false);
    if (isRefused) {
      return false;
    }

    return answers.includes(null) ? null : true;
  }

  // What the condition asks itself: of the window, or of the container it names.
  private answer(media: MediaCondition) {
    const { container, style, query } = media;
    const isAboutWindow = container === undefined;
    if (isAboutWindow) {
      return mediaMatches({
        media,
        viewport: this.viewport
      }) && (query === undefined || this.environment?.matches({
         query 
      }) === true);
    }

    const isAboutStyle = style !== undefined;
    if (isAboutStyle) {
      return containerStates?.isStyled({
        control: this.control,
        container,
        test: style,
        native: this.native
      }) ?? null;
    }

    const found = this.containers?.find({
      asks: asksOf(media),
      name: container
    }) ?? null;
    return found === null ? null : this.answerOf({
      media,
      found
    });
  }

  // What the condition asks of the container that was found.
  private answerOf({ media, found }: {
    media: MediaCondition;
    found: object;
  }) {
    const { container = "", stuck, scroll, query } = media;
    const isAboutStuck = stuck !== undefined;
    if (isAboutStuck) {
      return isStuck({
        control: found,
        edge: stuck
      });
    }

    const isAboutScroll = scroll !== undefined;
    if (isAboutScroll) {
      return containerStates?.isScrolled({
        container: found,
        scroll,
        native: this.native
      }) ?? null;
    }

    const isAboutName = asksOf(media) === Asks.NAME;
    if (isAboutName) {
      return true;
    }

    const viewport = this.containers?.sizeOf(container) ?? null;
    return viewport === null ? null : mediaMatches({
      media,
      viewport
    }) && (query === undefined || this.environment?.matches({
      query,
      viewport
    }) === true);
  }

  // Listens to the custom properties the matching style queries read, wherever they are set.
  private syncStyles(names: ReadonlySet<string>) {
    const key = [...names].sort().join();
    const isUnchanged = key === this.styleNames;
    if (isUnchanged) {
      return;
    }

    this.styleNames = key;
    this.unwatchStyles?.();
    const isAsked = names.size > 0;
    // What is around the element is known once it is in the tree
    const stops = isAsked ? [
      containerStates?.watchStyles({
        names,
        handler: this.refresh
      }),
      this.native.subscribe(this.control, "Loaded", this.refresh)
    ] : [];
    this.unwatchStyles = () => {
      for (const stop of stops) {
        stop?.();
      }
    };
  }

  private publishStyles({ rules, inlineText }: {
    rules: readonly Rule[];
    inlineText: string | null;
  }) {
    const active = rules.filter(rule => rule.customs !== undefined && this.isMediaActive(rule));
    containerStates?.publishStyles({
      control: this.control,
      values: new Map([...active.flatMap(({ customs = {} }) => Object.entries(customs)), ...inlineCustoms(inlineText)])
    });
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
