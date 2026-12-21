import { OPERATOR_KEY_STATES, type OperatorKeyState, type OperatorSettings } from "@openbot/contracts/ipc";
import { decodeRecord, requiredBoolean } from "@openbot/contracts/ipc-decoding";
import { type DynamicRecord, isOneOf } from "@openbot/contracts/runtime-values";

function keyState(record: DynamicRecord, field: string): OperatorKeyState {
  const value = record[field];
  if (!isOneOf(OPERATOR_KEY_STATES, value)) throw new Error(`Invalid ${field}.`);
  return value;
}

export function decodeOperatorSettings(value: unknown): OperatorSettings {
  const settings = decodeRecord(value, "operator settings");
  return {
    anthropicKey: keyState(settings, "anthropicKey"),
    composioKey: keyState(settings, "composioKey"),
    hermesFound: requiredBoolean(settings, "hermesFound"),
    brokerFound: requiredBoolean(settings, "brokerFound"),
    chatStateLost: requiredBoolean(settings, "chatStateLost"),
  };
}
