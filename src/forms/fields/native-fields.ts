import { checkAdapter, COLOR_ADAPTER, DATE_ADAPTER, NUMBER_ADAPTER, PASSWORD_ADAPTER, RATING_ADAPTER, selectionAdapter, SLIDER_ADAPTER, SWITCH_ADAPTER, TEXT_ADAPTER, TIME_ADAPTER } from "./field-adapters.ts";
import type { ItemValue } from "./field-adapters.ts";
import { ButtonKind } from "#src/forms/controller/form-controller.svelte.js";
import type { ButtonBinding, FormHandle } from "#src/forms/controller/form-controller.svelte.js";
import type { FieldValue } from "./validity.ts";
import { nullableBooleanOf } from "#src/components/convert.js";
import { control } from "#src/components/runtime.js";
import { untrack } from "svelte";
import { fieldAttachment, formFor } from "#src/forms/fields/field-attachment.js";
import type { FieldOptions, Listener, Unsubscribe } from "#src/forms/fields/field-attachment.js";

export type { FieldOptions } from "#src/forms/fields/field-attachment.js";

/**
 * Joins a TextBox (or an AutoSuggestBox) to the surrounding `Form`.
 *
 * @param options - The name, and the HTML validation attributes.
 * @returns The attachment to put after `@attach`.
 */
export function textField(options: FieldOptions) {
  return fieldAttachment({
    adapter: TEXT_ADAPTER,
    options
  });
}

/**
 * Joins a PasswordBox to the surrounding `Form`.
 *
 * @param options - The name, and the HTML validation attributes.
 * @returns The attachment to put after `@attach`.
 */
export function passwordField(options: FieldOptions) {
  return fieldAttachment({
    adapter: PASSWORD_ADAPTER,
    options
  });
}

/**
 * Joins a NumberBox to the surrounding `Form`; an empty box collects null.
 *
 * @param options - The name, and the HTML validation attributes (`min`, `max`, `step`).
 * @returns The attachment to put after `@attach`.
 */
export function numberField(options: FieldOptions) {
  return fieldAttachment({
    adapter: NUMBER_ADAPTER,
    options
  });
}

/**
 * Joins a Slider to the surrounding `Form`.
 *
 * @param options - The name, and the HTML validation attributes.
 * @returns The attachment to put after `@attach`.
 */
export function sliderField(options: FieldOptions) {
  return fieldAttachment({
    adapter: SLIDER_ADAPTER,
    options
  });
}

/**
 * Joins a RatingControl to the surrounding `Form`; no rating collects null.
 *
 * @param options - The name, and the HTML validation attributes.
 * @returns The attachment to put after `@attach`.
 */
export function ratingField(options: FieldOptions) {
  return fieldAttachment({
    adapter: RATING_ADAPTER,
    options
  });
}

/**
 * Joins a CheckBox, a ToggleButton or another control with `isChecked`.
 *
 * @param options - The name, `required` (it must be checked) and `checkedValue`.
 * @returns The attachment to put after `@attach`.
 */
export function checkField(options: FieldOptions) {
  return fieldAttachment({
    adapter: checkAdapter(nullableBooleanOf),
    options
  });
}

/**
 * Joins a ToggleSwitch to the surrounding `Form`.
 *
 * @param options - The name, `required` (it must be on) and `checkedValue`.
 * @returns The attachment to put after `@attach`.
 */
export function switchField(options: FieldOptions) {
  return fieldAttachment({
    adapter: SWITCH_ADAPTER,
    options
  });
}

function valuesOf({ itemValue, values }: {
  itemValue?: ItemValue | undefined;
  values?: readonly FieldValue[] | undefined;
}) {
  const hasValues = values !== undefined;
  if (!hasValues) {
    return itemValue;
  }

  return ({ index }: { index: number }) => values[index] ?? null;
}

/**
 * Joins a ComboBox or a RadioButtons to the surrounding `Form`; nothing selected collects null.
 *
 * @param options - The name, the validation attributes, and what a selection stands for: `values` or `itemValue`.
 * @returns The attachment to put after `@attach`.
 */
export function selectField(options: FieldOptions & {
  readonly itemValue?: ItemValue | undefined;
  readonly values?: readonly FieldValue[] | undefined;
}) {
  return fieldAttachment({
    adapter: selectionAdapter(valuesOf(options)),
    options
  });
}

/**
 * Joins a DatePicker or a CalendarDatePicker to the surrounding `Form`; the value is a Date.
 *
 * @param options - The name, and `required`, `min`, `max`.
 * @returns The attachment to put after `@attach`.
 */
export function dateField(options: FieldOptions) {
  return fieldAttachment({
    adapter: DATE_ADAPTER,
    options
  });
}

/**
 * Joins a TimePicker to the surrounding `Form`; the value is "HH:mm".
 *
 * @param options - The name, and `required`.
 * @returns The attachment to put after `@attach`.
 */
export function timeField(options: FieldOptions) {
  return fieldAttachment({
    adapter: TIME_ADAPTER,
    options
  });
}

/**
 * Joins a ColorPicker to the surrounding `Form`; the value is "#rrggbb".
 *
 * @param options - The name, and `required`.
 * @returns The attachment to put after `@attach`.
 */
export function colorField(options: FieldOptions) {
  return fieldAttachment({
    adapter: COLOR_ADAPTER,
    options
  });
}

/** The members a button has: WinUI's `ButtonBase`. */
interface ButtonControl {
  isEnabled: boolean;
  onClick(callback: Listener): Unsubscribe;
}

/**
 * Makes a Button (or any control with `onClick`) a button of the surrounding
 * `Form`: `submit` validates and submits, `reset` puts the fields back,
 * `button` does nothing to the form.
 *
 * @param options - What the click does (`submit` by default), and the form when the button is not inside its `Form`.
 * @returns The attachment to put after `@attach`.
 */
export function formButton({ kind = ButtonKind.SUBMIT, form: given }: {
  kind?: ButtonKind;
  form?: FormHandle | undefined;
} = {}) {
  return control<ButtonControl>(native => untrack(() => {
    const form = formFor({ form: given });
    const binding: ButtonBinding = {
      kind,
      isEnabled: () => native.isEnabled,
      setEnabled(isEnabled) {
        native.isEnabled = isEnabled;
      }
    };
    const removeButton = form.addButton(binding);
    const stopClick = native.onClick(() => {
      const isSubmit = kind === ButtonKind.SUBMIT;
      if (isSubmit) {
        form.trigger(binding);
      }

      const isReset = kind === ButtonKind.RESET;
      if (isReset) {
        form.reset();
      }
    });
    return () => {
      stopClick();
      removeButton();
    };
  }));
}
