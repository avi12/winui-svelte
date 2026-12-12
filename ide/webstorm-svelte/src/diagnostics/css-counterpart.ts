import { conversionsIn, Destination } from "winui-svelte-ide/convert/attribute-rewriter.ts";
import { titleOf } from "winui-svelte-ide/convert/css-rewrite.ts";
import { DiagnosticSeverity } from "intellij-svelte/entrypoints";

import { convertToEdit } from "#src/convert/convert-to-edit.ts";

export const CSS_COUNTERPART_MESSAGE = "Can be written as CSS";
export const CONVERT_ALL_TITLE = "Convert all winui-svelte attributes in this file to CSS";

function attributesOfferedByAnyDestination(text: string) {
  const conversions = Object.values(Destination).flatMap(destination =>
    conversionsIn({
      fileText: text,
      destination
    })
  );
  const attributes = new Map(conversions.map(({ attribute }) => [attribute.start, attribute]));
  return [...attributes.values()].toSorted((first, second) => first.start - second.start);
}

/**
 * Every attribute of a component of the library that has a CSS counterpart, flagged with the fix that moves it and
 * the fix (the Kotlin plugin's intention) that moves every one in the file. The fix of an attribute follows the
 * chosen destination, so an attribute only the other destination takes is flagged without it.
 */
export function cssCounterpartDiagnostics({
  text,
  destination
}: {
  text: string;
  destination: Destination;
}) {
  const { edit: allEdit } = convertToEdit({
    text,
    destination
  });
  const allFix =
    allEdit === undefined
      ? []
      : [
          {
            title: CONVERT_ALL_TITLE,
            scope: "file",
            edits: [allEdit]
          }
        ];
  const own = new Map(
    conversionsIn({
      fileText: text,
      destination
    }).map(conversion => [conversion.attribute.start, conversion])
  );
  return attributesOfferedByAnyDestination(text).map(attribute => {
    const conversion = own.get(attribute.start);
    const ownFix =
      conversion === undefined
        ? []
        : [
            {
              title: titleOf(conversion.rewrite),
              edits: conversion.edits
            }
          ];
    return {
      start: attribute.start,
      end: attribute.end,
      message: CSS_COUNTERPART_MESSAGE,
      severity: DiagnosticSeverity.INFORMATION,
      fixes: [...ownFix, ...allFix]
    };
  });
}
