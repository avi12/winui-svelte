import type { Translator } from "./translator.ts";
import { tracksOf } from "#src/css/translate/animation/animation-tracks.js";
import { report } from "./translator.ts";
import { type Rule, SEVERITY_ERROR } from "#src/css/translate/types.js";
import { lowerDeclarations } from "#src/css/translate/properties.js";
import type { LowerOptions } from "#src/css/parse/syntax/reader.js";
import { PAINT_TARGETS, PAINTED_IN_STATE } from "#src/css/parse/gradient/targets.js";
import { isTemplateDriven } from "#src/css/translate/state/state-properties.js";
import type { ResourceCatalogue } from "#src/css/runtime/sheets/resources.js";
import { buildTimeGroups } from "#src/css/translate/engine/lazy-groups.js";
import { hasStyle, resolveVariable } from "#src/css/runtime/sheets/resources.js";
import { unsupportedReason } from "#src/css/translate/unsupported/reasons.js";
import { gridTrackProblem } from "#src/css/translate/layout/grid-track-verdicts.js";
import { expandRule } from "#src/css/translate/functions/keywords/wide-keywords.js";
import { boxLonghands, hasBorderSide } from "#src/css/translate/layout/rule-longhands.js";
import { computeDeclarations } from "#src/css/translate/engine/cascade.js";
import { sizeDeclarations } from "#src/css/translate/text/build/sized-text.js";

// Every keyframe property must be one WinUI animates, found now rather than when the animation runs.
/** Reports what the keyframes cannot do. */
export function validateKeyframes(translator: Translator) {
  for (const keyframes of translator.keyframes) {
    tracksOf({
      keyframes,
      report: ({ message, at }) => report({
        translator,
        severity: SEVERITY_ERROR,
        message,
        position: at
      })
    });
  }
}

// Lowering every rule alone finds what has no WinUI meaning before the app runs.
// A visual state's brush is one for every element, so it cannot be painted from a size.
function reportPaintedState({ rule, writes, report }: {
  rule: Rule;
  writes: ReturnType<typeof lowerDeclarations>["writes"];
  report: LowerOptions["report"];
}) {
  const { elementType } = rule;
  const declaration = rule.declarations.find(({ property }) => property === "background-image");
  const isPainted = writes.some(write => PAINT_TARGETS.has(write.target));
  const isDriven = elementType !== null && isTemplateDriven({
    elementType,
    rule
  });
  const isRefused = isPainted && isDriven && declaration !== undefined;
  if (isRefused) {
    report({
      severity: SEVERITY_ERROR,
      message: PAINTED_IN_STATE,
      position: declaration.at
    });
  }
}

/** Reports what the rules cannot do. */
export function validateRules({ translator, catalogue }: {
  translator: Translator;
  catalogue: ResourceCatalogue;
}) {
  const groups = buildTimeGroups();
  const shorthands = new Map(groups.flatMap(group => [...group.shorthands ?? []]));
  const hasSides = hasBorderSide(translator.rules);
  for (const rule of translator.rules) {
    const options: LowerOptions = {
      elementType: rule.elementType,
      resolveVariable({ declaration, name, kind }) {
        const resolution = resolveVariable({
          catalogue,
          name,
          kind
        });
        if (resolution.isFound) {
          declaration.resource = resolution.key;
        }

        return resolution;
      },
      keyframes: {
        find: name => translator.keyframes.findLast(keyframes => keyframes.name === name),
        isComplete: false
      },
      hasStyle: key => hasStyle({
        catalogue,
        key
      }),
      explainUnsupported: unsupportedReason,
      explainGridTrack: gridTrackProblem,
      report: ({ severity, message, position }) => report({
        translator,
        severity,
        message,
        position
      })
    };
    rule.declarations = boxLonghands({
      written: rule.declarations,
      longhands: expandRule({
        declarations: rule.declarations,
        options,
        shorthands,
        groups
      }),
      options,
      shorthands,
      hasSides,
      tries: translator.positionTries
    });
    rule.declarations = sizeDeclarations({
      rule,
      report: options.report
    });
    const lowered = lowerDeclarations({
      computed: computeDeclarations({
        matched: [rule],
        inline: []
      }),
      options,
      extraGroups: groups
    });
    reportPaintedState({
      rule,
      writes: lowered.writes,
      report: options.report
    });
  }
}
