import { HasMarker } from "#src/css/parse/selectors/has-markers.js";
import { ControlState } from "#src/css/parse/selectors/parts/control-state.js";
import { pseudoClassOf } from "#src/css/parse/selectors/parts/state-names.js";
import { canBeInState } from "#src/css/relational/selectors/matching/element-members.js";
import type { TemplateElement } from "#src/css/relational/selectors/template-elements.js";
import { type Diagnostic, PseudoState, type Rule, SEVERITY_ERROR } from "#src/css/translate/types.js";

const SCOPE_CLASS = /^svelte-/u;
// Where a state an author may look for on an element is told instead.
const ELSEWHERE: ReadonlyMap<string, string> = new Map([
  [`radio-button${ControlState.INDETERMINATE}`, "ask the group whether nothing in it is chosen: .group:not(:has(:checked)) radio-button"],
  [`date-picker${ControlState.OPEN}`, "its flyout has no property or event of its own; a CalendarDatePicker says when it is open"],
  [`time-picker${ControlState.OPEN}`, "its flyout has no property or event of its own"],
  [`drop-down-button${ControlState.OPEN}`, "the flyout says when it opens and closes: set a class from its onopened and onclosed"],
  [`split-button${ControlState.OPEN}`, "the flyout says when it opens and closes: set a class from its onopened and onclosed"]
]);

// Whether the rule may style the element: its classes are there, or an expression may write them.
function isStyledBy({ element, rule }: {
  element: TemplateElement;
  rule: Rule;
}) {
  const isType = rule.elementType === null || element.tag === null || rule.elementType === element.tag;
  const wanted = rule.classes.filter(name => !SCOPE_CLASS.test(name) && !name.startsWith(HasMarker.ON));
  return isType && wanted.every(name => element.hasDynamicClass || element.classes.includes(name) || element.conditionalClasses.includes(name));
}

function neverIn({ rule, elements }: {
  rule: Rule;
  elements: readonly TemplateElement[];
}) {
  const asked = [...rule.state === null ? [] : [rule.state], ...rule.moreStates ?? []];
  const styled = elements.filter(element => isStyledBy({
    element,
    rule
  }));
  const state = asked.find(each => styled.length > 0 && styled.every(({ tag }) => !canBeInState({
    tag,
    state: each
  })));
  const isPossible = state === undefined || state === ControlState.READ_ONLY;
  return isPossible ? null : {
    state,
    tags: [...new Set(styled.map(({ tag }) => tag ?? ""))]
  };
}

function reasonFor({ state, tags }: {
  state: PseudoState;
  tags: readonly string[];
}) {
  const [advice] = tags.flatMap(tag => ELSEWHERE.get(`${tag}${state}`) ?? []);
  const isDisabling = state === PseudoState.DISABLED || state === ControlState.ENABLED;
  const plain = isDisabling ? "only a control can be disabled" : "it has no member that says so";
  return advice ?? plain;
}

/** The rules that ask for a state none of the elements they style is ever in, as a border is never checked. */
export function elementStateDiagnostics({ rules, elements, filename }: {
  rules: readonly Rule[];
  elements: readonly TemplateElement[];
  filename: string;
}) {
  return rules.flatMap(rule => {
    const [declaration] = rule.declarations;
    const never = neverIn({
      rule,
      elements
    });
    const isFine = never === null || declaration === undefined;
    return isFine ? [] : [{
      severity: SEVERITY_ERROR,
      message: `${pseudoClassOf(never.state)} has no WinUI meaning on ${never.tags.map(tag => `<${tag}>`).join(", ")} (${reasonFor(never)})`,
      file: filename,
      at: declaration.at
    } satisfies Diagnostic];
  });
}
