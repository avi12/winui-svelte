export const ValueKind = {
  QUOTED: "quoted",
  EXPRESSION: "expression",
  BARE: "bare"
} as const;
export type ValueKind = (typeof ValueKind)[keyof typeof ValueKind];

export interface ValueNode {
  kind: ValueKind;
  start: number;
  end: number;
  text: string;
}

export interface AttributeNode {
  name: string;
  start: number;
  end: number;
  value: ValueNode | undefined;
}

export interface TagNode {
  name: string;
  start: number;
  nameEnd: number;
  attributes: AttributeNode[];
  /** The `{name}` shorthands, which pass the variable of that name to the prop of that name. */
  shorthands: AttributeNode[];
}

export interface AttributeValue {
  tag: string;
  attribute: string;
  value: string;
  valueStart: number;
  valueEnd: number;
}
