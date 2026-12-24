import type { FieldAdapter } from "./field-adapters.ts";
import { reportField } from "./field-report.ts";
import { FormController, formOf } from "#src/forms/controller/form-controller.svelte.js";
import type { FieldBinding, FormHandle } from "#src/forms/controller/form-controller.svelte.js";
import type { Constraints, FieldValue, ValidityFlag } from "./validity.ts";
import { brushOf } from "#src/components/convert.js";
import { AutomationProperties, VirtualKey } from "#src/components/generated/bindings.js";
import type { DependencyObject } from "#src/components/generated/bindings.js";
import { control } from "#src/components/runtime.js";
import { focusElement } from "#src/renderer/host/element/focus-element.js";
import type { Focusable } from "#src/renderer/host/element/focus-element.js";
import { untrack } from "svelte";

// The attachments that join a WinUI control to a Form:
// `<TextBox bind:text {@attach textField({ name: "email", required: true })} />`.
// The control stays the one place its value lives (bind: still works); the
// form reads it through the control's own property and event.

const ERROR_BORDER_COLOR = "#c42b1c";

/** A callback of a control's event. */
export type Listener = () => void;

/** Removes what a subscription added. */
export type Unsubscribe = () => void;

/** The members every field control has: WinUI's `Control`. */
interface FieldControl extends DependencyObject, Focusable {
  isEnabled: boolean;
  borderBrush: object | null;
  onKeyDown(callback: (...args: unknown[]) => void): Unsubscribe;
  onLostFocus(callback: Listener): Unsubscribe;
}

/** What a field takes besides the HTML validation attributes. */
export interface FieldOptions extends Constraints {
  /** The name the value is collected under, as an input's `name`. */
  readonly name: string;
  /** The form the field belongs to, when it is not inside that form's `Form` (HTML's `form` attribute). */
  readonly form?: FormHandle | undefined;
  /** Replaces the default message of a failure. */
  readonly messages?: Partial<Record<ValidityFlag, string>> | undefined;
  /** The accessible name of the control (UI Automation's Name). */
  readonly label?: string | undefined;
  /**
   * For a check box or switch: collected as this when checked, and left out when not (HTML's `value`).
   * Without it, the field is always collected, as true or false.
   */
  readonly checkedValue?: FieldValue | undefined;
  /** Whether an error shows on the control itself (a red border and the accessible help text); on by default. */
  readonly isErrorShown?: boolean | undefined;
}

function isKeyArgs(args: unknown): args is {
  key: number;
} {
  return typeof args === "object" && args !== null && "key" in args && typeof args.key === "number";
}

/** The form a field belongs to. */
export function formFor(options: { form?: FormHandle | undefined }) {
  const form = options.form ?? formOf();
  const isForm = form instanceof FormController;
  if (!isForm) {
    throw new Error("a form field or button was put outside a <Form>; pass `form` to join one elsewhere");
  }

  return form;
}

interface BorderState {
  previous: object | null;
  isSet: boolean;
}

function present({ native, message, border }: {
  native: FieldControl;
  message: string;
  border: BorderState;
}) {
  AutomationProperties.setHelpText(native, message);
  const isError = message !== "";
  const isToShow = isError && !border.isSet;
  if (isToShow) {
    border.previous = native.borderBrush;
    border.isSet = true;
    native.borderBrush = brushOf(ERROR_BORDER_COLOR);
    return;
  }

  const isToClear = !isError && border.isSet;
  if (isToClear) {
    native.borderBrush = border.previous;
    border.isSet = false;
  }
}

function bindingOf<Adapted extends object>({ native, adapter, options }: {
  native: Adapted & FieldControl;
  adapter: FieldAdapter<Adapted>;
  options: FieldOptions;
}) {
  const border: BorderState = {
    previous: null,
    isSet: false
  };
  const { isErrorShown = true } = options;
  const binding: FieldBinding = {
    name: options.name,
    constraints: {
      ...options,
      type: options.type ?? adapter.type
    },
    messages: options.messages ?? {},
    checkedValue: options.checkedValue,
    isTextEntry: adapter.isTextEntry,
    read: () => adapter.read(native),
    subscribe: listener => adapter.subscribe({
      control: native,
      listener
    }),
    capture: () => adapter.capture(native),
    focus: () => focusElement({ control: native }),
    isEnabled: () => native.isEnabled,
    setEnabled(isEnabled) {
      native.isEnabled = isEnabled;
    },
    report: report => reportField({
      control: native,
      report
    }),
    present(message) {
      if (isErrorShown) {
        present({
          native,
          message,
          border
        });
      }
    }
  };
  return binding;
}

function listenToKeys({ native, form, isTextEntry }: {
  native: FieldControl;
  form: FormController;
  isTextEntry: boolean;
}) {
  return native.onKeyDown((_sender, args) => {
    if (!isKeyArgs(args)) {
      return;
    }

    const isEnter = args.key === VirtualKey.Enter;
    const isMultiline = "acceptsReturn" in native && native.acceptsReturn === true;
    const isImplicitSubmit = isEnter && isTextEntry && !isMultiline;
    if (isImplicitSubmit) {
      form.submitImplicitly();
    }

    const isEscape = args.key === VirtualKey.Escape;
    if (isEscape) {
      form.cancel();
    }
  });
}

/** The attachment that makes a control a field of the form. */
export function fieldAttachment<Adapted extends object>({ adapter, options }: {
  adapter: FieldAdapter<Adapted>;
  options: FieldOptions;
}) {
  return control<Adapted & FieldControl>(native => untrack(() => {
    const form = formFor(options);
    const hasLabel = options.label !== undefined;
    if (hasLabel) {
      AutomationProperties.setName(native, options.label);
    }

    const joined = form.register(
      bindingOf({
        native,
        adapter,
        options
      })
    );
    const stopKeys = listenToKeys({
      native,
      form,
      isTextEntry: adapter.isTextEntry
    });
    const stopBlur = native.onLostFocus(() => {
      joined.state.isTouched = true;
      form.refresh();
    });
    return () => {
      stopKeys();
      stopBlur();
      joined.unregister();
    };
  }));
}
