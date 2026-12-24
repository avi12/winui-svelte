import { FormValues } from "./form-values.ts";
import type { FormObject } from "./form-values.ts";
import type { FieldReport } from "#src/forms/fields/field-report.js";
import { validityOf } from "#src/forms/fields/validity.js";
import type { FieldValue } from "#src/forms/fields/validity.js";
import { getContext, setContext } from "svelte";
import { SvelteMap } from "svelte/reactivity";
import { ButtonKind, FieldState } from "#src/forms/controller/form-types.svelte.js";
import type { ButtonBinding, FieldBinding, FormHandle, FormOptions, FormSubmission, Listener } from "#src/forms/controller/form-types.svelte.js";

export { ButtonKind, FieldState } from "#src/forms/controller/form-types.svelte.js";
export type { ButtonBinding, FieldBinding, FormHandle, FormOptions, FormSubmission, FormSubmitEvent, InvalidField } from "#src/forms/controller/form-types.svelte.js";

function entryOf({ binding, value }: {
  binding: FieldBinding;
  value: FieldValue;
}) {
  const isAlways = binding.checkedValue === undefined;
  if (isAlways) {
    return value;
  }

  return value === true ? binding.checkedValue : undefined;
}

/** The state of one form, shared with the fields and buttons inside it. */
export class FormController implements FormHandle {
  isPending = $state(false);
  isSubmitted = $state(false);
  fields = $state.raw<readonly FieldState[]>([]);
  private buttons: readonly ButtonBinding[] = [];
  private readonly options: FormOptions;
  private abort = new AbortController();
  private schemaMessages = new SvelteMap<string, string>();
  private reporter: ((report: FieldReport | null) => void) | null = null;

  constructor(options: FormOptions) {
    this.options = options;
  }

  get isValid() {
    return this.fields.every(field => field.isValid);
  }

  field(name: string) {
    return this.fields.find(field => field.name === name);
  }

  /** Says whether the form is valid to `report` now and after each change; returns what stops it. */
  reportTo(report: (report: FieldReport | null) => void) {
    this.reporter = report;
    this.reportForm();
    return () => {
      this.reporter = null;
      report(null);
    };
  }

  private reportForm() {
    this.reporter?.({
      isRequired: null,
      isValid: this.isValid,
      isAnswered: false,
      isOutOfRange: null
    });
  }

  /** Joins a control to the form; returns the field and what takes it out. */
  register(binding: FieldBinding) {
    const state = new FieldState({
      binding,
      form: this,
      restore: binding.capture()
    });
    const stopListening = binding.subscribe(() => {
      state.isDirty = true;
      this.refresh();
    });
    state.value = binding.read();
    this.fields = [...this.fields, state];
    this.refresh();
    return {
      state,
      unregister: () => {
        stopListening();
        binding.present("");
        binding.report?.(null);
        this.fields = this.fields.filter(field => field !== state);
        this.refresh();
      }
    };
  }

  /** Adds a button; returns what takes it out. */
  addButton(button: ButtonBinding) {
    this.buttons = [...this.buttons, button];
    return () => {
      this.buttons = this.buttons.filter(candidate => candidate !== button);
    };
  }

  /** Reads every field, checks it, and shows the error where one is due. */
  refresh() {
    const object = this.values().toObject();
    this.checkSchema(object);
    for (const field of this.fields) {
      this.revalidate(field);
    }

    this.reportForm();
  }

  private checkSchema(object: FormObject) {
    this.schemaMessages = new SvelteMap();
    const { schema } = this.options;
    const hasSchema = schema !== undefined;
    if (!hasSchema) {
      return;
    }

    const parsed = schema.safeParse(object);
    if (parsed.success) {
      return;
    }

    for (const issue of parsed.error.issues) {
      const [first] = issue.path;
      const name = typeof first === "string" ? first : undefined;
      const isFormLevel = name === undefined;
      if (isFormLevel) {
        continue;
      }

      if (!this.schemaMessages.has(name)) {
        this.schemaMessages.set(name, issue.message);
      }
    }
  }

  private revalidate(field: FieldState) {
    const { binding } = field;
    const value = binding.read();
    const ownResult = validityOf({
      value,
      constraints: binding.constraints,
      customMessage: field.customMessage,
      messages: binding.messages
    });
    const schemaMessage = this.schemaMessages.get(field.name) ?? "";
    const isSchemaOnly = ownResult.validity.valid && schemaMessage !== "";
    const result = isSchemaOnly ? validityOf({
      value,
      constraints: binding.constraints,
      customMessage: schemaMessage
    }) : ownResult;
    field.value = value;
    field.validity = result.validity;
    field.message = result.message;
    const { min, max } = binding.constraints;
    const isLimited = min !== undefined || max !== undefined;
    binding.report?.({
      isRequired: field.isRequired,
      isValid: field.isValid,
      isAnswered: field.isAnswered,
      isOutOfRange: isLimited ? field.validity.rangeUnderflow || field.validity.rangeOverflow : null
    });
    const shown = field.isUserInvalid ? field.message : "";
    const isChanged = shown !== field.shown;
    if (isChanged) {
      field.shown = shown;
      binding.present(shown);
    }
  }

  values() {
    const values = new FormValues();
    for (const field of this.fields) {
      const { binding } = field;
      const isIncluded = binding.isEnabled();
      const value = binding.read();
      const entry = isIncluded ? entryOf({
        binding,
        value
      }) : undefined;
      const isCollected = entry !== undefined;
      if (isCollected) {
        values.append({
          name: field.name,
          value: entry
        });
      }
    }
    return values;
  }

  checkValidity() {
    this.refresh();
    return this.isValid;
  }

  reportValidity() {
    this.refresh();
    for (const field of this.fields) {
      field.isTouched = true;
    }
    this.isSubmitted = true;
    this.refresh();
    const firstInvalid = this.fields.find(field => !field.isValid);
    firstInvalid?.focus();
    return this.isValid;
  }

  private invalidFields() {
    return this.fields.filter(field => !field.isValid).map(field => ({
      name: field.name,
      message: field.message,
      validity: field.validity
    }));
  }

  async requestSubmit({ submitter = null }: {
    submitter?: ButtonBinding | null;
  } = {}) {
    if (this.isPending) {
      return false;
    }

    this.isSubmitted = true;
    const { isNoValidate } = this.options;
    const isStopped = !isNoValidate && !this.reportValidity();
    if (isStopped) {
      this.options.onInvalid(this.invalidFields());
      return false;
    }

    await this.deliver(submitter);
    return true;
  }

  async submit() {
    await this.deliver(null);
  }

  private async deliver(submitter: ButtonBinding | null) {
    this.refresh();
    const formData = this.values();
    const object = formData.toObject();
    const { schema } = this.options;
    const parsed = schema?.safeParse(object);
    const data = parsed?.success === true ? parsed.data : object;
    this.abort = new AbortController();
    const submission: FormSubmission<unknown> = {
      data,
      formData,
      event: {
        submitter
      },
      signal: this.abort.signal
    };
    await this.options.onSubmit(submission);
    await this.runAction(submission);
  }

  private async runAction(submission: FormSubmission<unknown>) {
    const result = this.options.action(submission);
    const isAsync = result instanceof Promise;
    if (!isAsync) {
      return;
    }

    const disabled = this.disableAll();
    this.isPending = true;
    try {
      await result;
    } finally {
      this.isPending = false;
      for (const restore of disabled) {
        restore();
      }
    }
  }

  // Controls and buttons that were enabled are disabled while the action runs,
  // and enabled again by the functions this returns.
  private disableAll() {
    const targets = [...this.fields.map(field => field.binding), ...this.buttons];
    const restores: Listener[] = [];
    for (const target of targets) {
      if (target.isEnabled()) {
        target.setEnabled(false);
        restores.push(() => target.setEnabled(true));
      }
    }
    return restores;
  }

  /** Runs `requestSubmit` for a click or a key: a failure goes to `onError`, or surfaces as any handler's would. */
  trigger(submitter: ButtonBinding | null) {
    this.requestSubmit({ submitter }).catch((error: unknown) => {
      this.reportError(error);
    });
  }

  private reportError(error: unknown) {
    const { onError } = this.options;
    onError(error);
  }

  /** Enter in a single-line field: clicks the first enabled submit button, or submits a form of one text field. */
  submitImplicitly() {
    const submitButton = this.buttons.find(button => button.kind === ButtonKind.SUBMIT);
    const hasSubmitButton = submitButton !== undefined;
    if (hasSubmitButton) {
      if (submitButton.isEnabled()) {
        this.trigger(submitButton);
      }

      return;
    }

    const entries = this.fields.filter(field => field.binding.isTextEntry);
    const isOnlyEntry = entries.length === 1;
    if (isOnlyEntry) {
      this.trigger(null);
    }
  }

  /** Escape in a field: tells the app the user cancelled. */
  cancel() {
    this.options.onCancel();
  }

  reset() {
    this.abort.abort();
    for (const field of this.fields) {
      field.restore();
      field.customMessage = "";
      field.isTouched = false;
      field.isDirty = false;
    }
    this.isSubmitted = false;
    this.refresh();
    this.options.onReset();
  }
}

const FORM_CONTEXT_KEY = Symbol("winui-svelte.form");

/**
 * Makes a form the one the components below it join.
 *
 * @param controller - The form's controller.
 */
export function provideForm(controller: FormController) {
  setContext(FORM_CONTEXT_KEY, controller);
}

/**
 * The form a field or button sits in, or undefined when it is in none. Call it
 * while a component is made, or inside an attachment.
 *
 * @returns The controller of the nearest `Form` above.
 */
export function formOf() {
  return getContext<FormController | undefined>(FORM_CONTEXT_KEY);
}
