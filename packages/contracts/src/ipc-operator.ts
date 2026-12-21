export const OPERATOR_KEY_KINDS = ["anthropic", "composio"] as const;
export type OperatorKeyKind = (typeof OPERATOR_KEY_KINDS)[number];

export const OPERATOR_KEY_STATES = ["saved", "app", "missing"] as const;
export type OperatorKeyState = (typeof OPERATOR_KEY_STATES)[number];

export const OPERATOR_KEY_LIMIT = 4_096;

export interface OperatorSettings {
  anthropicKey: OperatorKeyState;
  composioKey: OperatorKeyState;
  hermesFound: boolean;
  brokerFound: boolean;
  chatStateLost: boolean;
}

export interface OperatorSaveKeyInput {
  kind: OperatorKeyKind;
  value: string;
}
