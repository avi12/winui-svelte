import type { FormValues } from "./form-values.ts";
import type { FieldReport } from "#src/forms/fields/field-report.js";
import { VALID_STATE } from "#src/forms/fields/validity.js";
import type { Constraints, FieldValue, ValidityFlag, ValidityState } from "#src/forms/fields/validity.js";
import type { z } from "zod";
import type { FormController } from "#src/forms/controller/form-controller.svelte.js";

// The form's state: the fields that registered, what they hold, whether each
// is valid, and the submit flow. Plain objects stand for the controls (a
// FieldBinding), so the rules run in a test without WinUI; native-fields.ts
// makes the bindings from real controls.
/** A callback of a control's event. */
export 
type Listener = () => void;

type Unsubscribe = () => void;

/** What a form does with a control: read it, listen to it, restore it, show an error on it. */
export interface FieldBinding {
  readonly name: string;
  readonly constraints: Constraints;
  readonly messages: Partial<Record<ValidityFlag, string>>;
  /** A check box or switch is collected as this when checked, and left out when not (HTML's `value`). */
  readonly checkedValue: FieldValue | undefined;
  readonly isTextEntry: boolean;
  read(): FieldValue;
  subscribe(listener: Listener): Unsubscribe;
  /** Takes the control's value now and returns what puts it back. */
  capture(): Listener;
  focus(): boolean;
  isEnabled(): boolean;
  setEnabled(isEnabled: boolean): void;
  /** Shows the error on the control; an empty message clears it. */
  present(message: string): void;
  /** Says what the form makes of the field now, for `:invalid` and the other form states of a rule; null when it leaves. */
  report?(report: FieldReport | null): void;
}

/** What a button does when clicked: HTML's `type` of a button. */
export const ButtonKind = {
  SUBMIT: "submit",
  RESET: "reset",
  BUTTON: "button"
} as const;

/** A button type: one of the `ButtonKind` values. */
export type ButtonKind = (typeof ButtonKind)[keyof typeof ButtonKind];

/** What a form does with a button that belongs to it. */
export interface ButtonBinding {
  readonly kind: ButtonKind;
  isEnabled(): boolean;
  setEnabled(isEnabled: boolean): void;
}

/** The button that submitted the form, as the `event` of a submit says. */
export interface FormSubmitEvent {
  readonly submitter: ButtonBinding | null;
}

/** What a submit hands the app. */
export interface FormSubmission<Data> {
  /** The values: the schema's output when the form has a schema, else the entries as an object. */
  readonly data: Data;
  /** The entries, in field order, repeated names kept. */
  readonly formData: FormValues;
  readonly event: FormSubmitEvent;
  /** Aborted when the form is reset while the action runs. */
  readonly signal: AbortSignal;
}

/** A field that failed, as `oninvalid` lists them. */
export interface InvalidField {
  readonly name: string;
  readonly message: string;
  readonly validity: ValidityState;
}

/** What the component hands the controller, read afresh each time. */
export interface FormOptions {
  readonly schema: z.ZodType | undefined;
  readonly isNoValidate: boolean;
  onSubmit(submission: FormSubmission<unknown>): void | Promise<void>;
  action(submission: FormSubmission<unknown>): void | Promise<void>;
  onInvalid(fields: readonly InvalidField[]): void;
  onReset(): void;
  onCancel(): void;
  onError(error: unknown): void;
}

/** One field of the form: what it holds, whether it is valid, and the controls to ask about it. */
export class FieldState {
  readonly name: string;
  readonly binding: FieldBinding;
  readonly restore: Listener;
  /** The value now (reactive). */
  value = $state<FieldValue>(null);
  /** The HTML `ValidityState` of the value (reactive). */
  validity = $state.raw<ValidityState>(VALID_STATE);
  /** The message of the first failure, "" when valid (reactive). */
  message = $state("");
  /** Whether the user has left the field, or the form was reported (reactive). */
  isTouched = $state(false);
  /** Whether the value has changed since the form was made or reset (reactive). */
  isDirty = $state(false);
  customMessage = $state("");
  shown = "";
  private readonly form: FormController;

  constructor({ binding, form, restore }: {
    binding: FieldBinding;
    form: FormController;
    restore: Listener;
  }) {
    this.restore = restore;
    this.name = binding.name;
    this.binding = binding;
    this.form = form;
  }

  /** Whether the field is required (reactive-free: it is fixed when the field joins). */
  get isRequired() {
    return this.binding.constraints.required === true;
  }

  get isValid() {
    return this.validity.valid;
  }

  /**
   * HTML's `:user-invalid`: invalid, and the user has left the field or tried
   * to submit; the state an error is shown for (reactive).
   */
  get isUserInvalid() {
    return this.isAnswered && !this.validity.valid;
  }

  /** Whether the user has left the field or tried to submit, which is when its answer is judged (reactive). */
  get isAnswered() {
    return this.isTouched || this.form.isSubmitted;
  }

  /** Makes the field invalid with a message of the app's own, until set again with ""; as `setCustomValidity` does. */
  setCustomValidity(message: string) {
    this.customMessage = message;
    this.form.refresh();
  }

  /** Whether the field is valid; shows nothing. */
  checkValidity() {
    return this.validity.valid;
  }

  /** Whether the field is valid; when it is not, shows the error and moves focus to it. */
  reportValidity() {
    this.isTouched = true;
    this.form.refresh();

    if (!this.validity.valid) {
      this.binding.focus();
    }

    return this.validity.valid;
  }

  focus() {
    return this.binding.focus();
  }
}

/** What an app holds of a form: `bind:handle` on `Form`. */
export interface FormHandle {
  /** True while an async `action` runs (reactive). */
  readonly isPending: boolean;
  /** True once a submit was tried since the form was made or reset (reactive). */
  readonly isSubmitted: boolean;
  /** True when every field is valid (reactive). */
  readonly isValid: boolean;
  /** The fields that joined, in order (reactive). */
  readonly fields: readonly FieldState[];
  /** The field of a name, undefined when none joined (reactive). */
  field(name: string): FieldState | undefined;
  /** The entries the fields hold now. */
  values(): FormValues;
  /** Validates, and submits when valid; resolves to whether it did. Like HTML's `requestSubmit`. */
  requestSubmit(options?: {
    submitter?: ButtonBinding | null;
  }): Promise<boolean>;
  /** Submits without validating and without the invalid event. Like HTML's `submit`. */
  submit(): Promise<void>;
  /** Puts every field back as it was when the form was made. */
  reset(): void;
  /** Whether every field is valid; shows nothing. */
  checkValidity(): boolean;
  /** Whether every field is valid; shows the errors and moves focus to the first invalid field. */
  reportValidity(): boolean;
}
