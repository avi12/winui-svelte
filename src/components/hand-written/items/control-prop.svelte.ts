import { untrack } from "svelte";

/** What a list component hands its control to. */
interface ControlProps<Control> {
  readonly oncontrol?: ((control: Control) => void | (() => void)) | undefined;
}

/**
 * Hands a list's control to the app's `oncontrol`, and to the next one when
 * the app gives another, once the cleanup of the one before ran.
 *
 * @param options - The component's props and its control.
 * @returns What ends it: the cleanup runs.
 */
export function handControl<Control>({ props, control }: {
  readonly props: ControlProps<Control>;
  readonly control: Control;
}) {
  let release = props.oncontrol?.(control);
  let isFollowing = false;
  $effect(() => {
    const { oncontrol } = props;
    const isFirst = !isFollowing;
    isFollowing = true;

    if (isFirst) {
      return;
    }

    untrack(() => {
      release?.();
      release = oncontrol?.(control);
    });
  });
  return () => {
    release?.();
  };
}
