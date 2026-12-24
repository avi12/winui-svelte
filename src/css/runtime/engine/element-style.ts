import type { CssNative, ReadProperty, StyledElement, StyledElementInput } from "./runtime-types.ts";
import type { PseudoState } from "#src/css/translate/types.js";
import type { ElementQueries } from "#src/css/runtime/queries/queries.js";
import type { ElementHas } from "#src/css/runtime/queries/has.js";
import { elements, keyframesVersion, native, resourceWrites, rules, versionedId, warnOnce, writeHandler } from "./sheet-registry.ts";
import { builtFor, classSeparator, lowerOptions } from "./style-build.ts";
import { extraGroups } from "./style-cache.ts";
import { parseInlineStyle } from "#src/css/runtime/sheets/inline.js";
import { createHas, createQueries, extraStateSupport, visualStates } from "./providers.ts";
import { isInStates, matchingRanked, statesOfRule, valuedXaml } from "#src/css/translate/engine/cascade.js";
import { COMPOSITION_PROPERTIES } from "#src/css/translate/engine/property-kit.js";
import type { Rule } from "#src/css/translate/types.js";
import { stateSupport } from "./state-support.ts";
import { splitInline } from "./inline-locals.ts";

// The one property a text block has a value of its own for from the start
const WRAPPING_PROPERTY = "TextWrapping";

/** Keeps the style of one element in step with its classes, states and queries. */
export class ElementStyle implements StyledElement {
  readonly control: object;
  readonly elementType: string;
  private classes = new Set<string>();
  private inlineText: string | null = null;
  private readonly states = new Set<PseudoState>();
  private readonly subscriptions = new Map<PseudoState, (() => void)[]>();
  private appliedKey: string | null = null;
  private appliedStyle: object | null = null;
  queries: ElementQueries | null | undefined;
  private has: ElementHas | null | undefined;
  private appliedWrites = "";
  private writeUndos: (() => void)[] = [];
  // The local values the style attribute wrote, by WinUI property, and what clears each.
  private readonly locals = new Map<string, {
    value: string;
    clear: () => void;
  }>();
  private isDisposed = false;
  private readonly refreshText: () => void;
  private readonly setWrappingStyled: StyledElementInput["setWrappingStyled"];
  private isWrappingStyled = false;

  constructor({ control, elementType, refreshText, setWrappingStyled }: StyledElementInput) {
    this.control = control;
    this.elementType = elementType;
    this.refreshText = refreshText;
    this.setWrappingStyled = setWrappingStyled;
    elements.add(this);
  }

  setClasses(classNames: string) {
    this.classes = new Set(classNames.split(classSeparator).filter(name => name !== ""));
    this.refresh();
  }

  setInlineStyle(cssText: string | null) {
    const isBlank = cssText === null || cssText.trim() === "";
    this.inlineText = isBlank ? null : cssText;
    this.refresh();
  }

  dispose() {
    this.isDisposed = true;
    elements.delete(this);
    for (const unsubscribers of this.subscriptions.values()) {
      for (const unsubscribe of unsubscribers) {
        unsubscribe();
      }
    }

    this.subscriptions.clear();
    this.queries?.dispose();
    this.has?.dispose();
    for (const undo of this.writeUndos) {
      undo();
    }
  }

  private inlineDeclarations() {
    const problems: string[] = [];
    const options = lowerOptions({
      elementType: this.elementType,
      problems
    });
    const declarations = this.inlineText === null ? [] : parseInlineStyle({
      cssText: this.inlineText,
      options,
      extra: new Map([...extraGroups.values()].flatMap(group => [...group.shorthands ?? []]))
    });
    const hasProblems = problems.length > 0;
    if (hasProblems) {
      throw new Error(`<${this.elementType}> style: ${problems.join("; ")}`);
    }

    return declarations;
  }

  refresh() {
    const currentNative = native;
    const canRefresh = currentNative !== null && !this.isDisposed;
    if (!canRefresh) {
      return;
    }

    const host = {
      control: this.control,
      classes: this.classes,
      native: currentNative,
      refresh: () => {
        this.refresh();
      }
    };
    this.queries ??= createQueries?.(host);
    // Null, and asked again, until the element's classes have a `:has()` marker.
    this.has ??= createHas?.(host);
    const every = matchingRanked({
      rules,
      facts: {
        elementType: this.elementType,
        classes: this.has?.classesWith(this.classes) ?? this.classes,
        states: this.states,
        isStarting: this.queries?.isSettled === false
      },
      isStateIgnored: true,
      isMediaIgnored: true
    });
    const candidates = visualStates?.drive(this, every, currentNative) ?? every;
    this.syncStates(new Set([...candidates.flatMap(({ rule }) => statesOfRule(rule)), ...this.has?.wanted() ?? []]));
    this.has?.publish(this.states);
    this.queries?.sync({
      candidates: every.map(({ rule }) => rule),
      inlineText: this.inlineText
    });
    const matched = candidates.filter(({ rule }) => this.isRuleActive(rule));
    const { locals, styled: inline } = splitInline({
      elementType: this.elementType,
      inline: this.inlineDeclarations(),
      matched
    });
    this.applyLocals({
      currentNative,
      locals
    });
    const inlineKey = inline.map(({ property, value }) => `${property}:${value}`).join(";");
    const isAnimated = [...matched.flatMap(({ rule }) => rule.declarations), ...inline].some(({ property }) => property === "animation-name");
    // The key carries each rule's sheet version, so an element is restyled
    // only when a sheet it matches was replaced.
    const key = [this.elementType, ...matched.map(({ id }) => versionedId(id)), inlineKey, isAnimated ? keyframesVersion : ""].join("|");
    const isKeyApplied = key === this.appliedKey;
    if (isKeyApplied) {
      return;
    }

    const isUnstyled = matched.length === 0 && inline.length === 0;
    const hasAppliedStyle = this.appliedKey !== null;
    const isStillUnstyled = isUnstyled && !hasAppliedStyle;
    if (isStillUnstyled) {
      return;
    }

    const built = builtFor({
      key,
      elementType: this.elementType,
      matched,
      inline
    });
    const isStyleApplied = built.style === this.appliedStyle;
    if (!isStyleApplied) {
      currentNative.setStyle({
        control: this.control,
        style: built.style,
        properties: built.setters.map(({ property }) => property),
        valuedXaml: () => valuedXaml({
          elementType: this.elementType,
          setters: built.setters
        }),
        plainXaml: () => valuedXaml({
          elementType: this.elementType,
          setters: []
        })
      });
      this.appliedStyle = built.style;
    }

    const isWrappingStyled = built.setters.some(({ property }) => property === WRAPPING_PROPERTY);
    const isWrappingChanged = isWrappingStyled !== this.isWrappingStyled;
    if (isWrappingChanged) {
      this.isWrappingStyled = isWrappingStyled;
      this.setWrappingStyled?.(isWrappingStyled);
    }

    this.applyWrites({
      currentNative,
      writes: [...built.writes, ...resourceWrites(matched)]
    });
    this.appliedKey = isUnstyled ? null : key;
  }

  // Writes each changed local value and clears the ones the attribute dropped,
  // so a value that changes every frame costs one property write.
  private applyLocals({ currentNative, locals }: {
    currentNative: CssNative;
    locals: ReadonlyMap<string, string>;
  }) {
    for (const [property, { clear }] of this.locals) {
      if (!locals.has(property)) {
        clear();
        this.locals.delete(property);
      }
    }

    for (const [property, value] of locals) {
      const isApplied = this.locals.get(property)?.value === value;
      if (isApplied) {
        continue;
      }

      const clear = currentNative.setLocal({
        control: this.control,
        property,
        value
      });
      if (clear === null) {
        warnOnce(`<${this.elementType}> has no ${property}, so its style attribute leaves it out there`);
        continue;
      }

      this.locals.set(property, {
        value,
        clear
      });
    }
  }

  private applyWrites({ currentNative, writes }: {
    currentNative: CssNative;
    writes: {
      target: string;
      value: string;
    }[];
  }) {
    const signature = writes.map(({ target, value }) => `${target}=${value}`).join(";");
    const isSignatureApplied = signature === this.appliedWrites;
    if (isSignatureApplied) {
      return;
    }

    for (const undo of this.writeUndos) {
      undo();
    }

    this.writeUndos = writes.flatMap(({ target, value }) => {
      const isGrid = target === "columns" || target === "rows";
      if (isGrid) {
        currentNative.setGridDefinitions(this.control, target, value);
        return [];
      }

      const isComposition = COMPOSITION_PROPERTIES.has(target);
      if (isComposition) {
        return [currentNative.setComposition({
          control: this.control,
          property: target,
          value
        })];
      }

      const undo = writeHandler(target)?.({
        control: this.control,
        value,
        native: currentNative,
        refreshText: this.refreshText
      });
      return undo ? [undo] : [];
    });
    this.appliedWrites = signature;
  }

  private isRuleActive(rule: Rule) {
    return this.isInStates(rule) && (this.queries?.isMediaActive(rule) ?? true);
  }

  isInStates(rule: Pick<Rule, "state" | "moreStates" | "notStates">) {
    return isInStates({
      rule,
      states: this.states
    });
  }

  private readProperty: ReadProperty = property => (native === null ? undefined : native.read({
    control: this.control,
    property
  }));

  // Listens for exactly the states some matching rule asks about.
  private syncStates(wanted: Set<PseudoState>) {
    for (const [state, unsubscribers] of this.subscriptions) {
      if (!wanted.has(state)) {
        for (const unsubscribe of unsubscribers) {
          unsubscribe();
        }

        this.subscriptions.delete(state);
        this.states.delete(state);
      }
    }

    for (const state of wanted) {
      if (!this.subscriptions.has(state)) {
        this.subscribeTo(state);
      }
    }
  }

  private subscribeTo(state: PseudoState) {
    const support = stateSupport.get(state) ?? extraStateSupport?.({
      state,
      control: this.control
    });
    const currentNative = native;
    const canSubscribe = currentNative !== null && support != null;
    if (!canSubscribe) {
      return;
    }

    const { bindings, initially, watch } = support;
    const read = () => initially?.(this.readProperty) === true;
    const unsubscribers = bindings.flatMap(({ event, isActive }) => currentNative.subscribe(this.control, event, () => this.setState({
      state,
      isActive: isActive(this.readProperty)
    })) ?? []);
    unsubscribers.push(
      ...watch?.({
        control: this.control,
        native: currentNative,
        changed: () => this.setState({
          state,
          isActive: read()
        })
      }) ?? []
    );

    const hasNoSubscriptions = unsubscribers.length === 0;
    if (hasNoSubscriptions) {
      const events = bindings.length === 0 ? "it" : `any of ${bindings.map(binding => binding.event).join(", ")}`;
      warnOnce(`:${state} on <${this.elementType}> does nothing: the control never reports ${events}`);
    }

    this.subscriptions.set(state, unsubscribers);

    if (read()) {
      this.states.add(state);
    }
  }

  private setState({ state, isActive }: {
    state: PseudoState;
    isActive: boolean;
  }) {
    const isChanged = isActive !== this.states.has(state);
    if (!isChanged) {
      return;
    }

    if (isActive) {
      this.states.add(state);
    } else {
      this.states.delete(state);
    }

    this.refresh();
  }
}
