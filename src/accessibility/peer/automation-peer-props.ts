import type { AutomationRole } from "./automation-role.ts";
import type { Snippet } from "svelte";

/** The props of `AutomationPeer`. */
export interface AutomationPeerProps {
  /** What a screen reader calls the control. */
  readonly name: string;
  /** What tests and scripts find the control by. */
  readonly automationId?: string | undefined;
  /** `custom` when omitted. */
  readonly role?: AutomationRole | undefined;
  /** The value it reads; omitted, the control has no value. */
  readonly value?: string | undefined;
  /** Invoke, by a screen reader or by Enter and Space; omitted, it cannot be invoked. */
  readonly oninvoke?: (() => void) | undefined;
  /** A screen reader sets the value; omitted, the value is read only. */
  readonly onvaluechange?: ((value: string) => void) | undefined;
  /** What the control draws; screen readers do not look inside it. */
  readonly children?: Snippet | undefined;
}
