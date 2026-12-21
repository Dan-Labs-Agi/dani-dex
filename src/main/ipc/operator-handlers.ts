import { OPERATOR_KEY_KINDS, OPERATOR_KEY_LIMIT, type OperatorSaveKeyInput } from "@openbot/contracts/ipc";
import { isBoolean, isOneOf } from "@openbot/contracts/runtime-values";
import type { OperatorService } from "../operator-service";
import { handler, type IpcGroupHandlers, payloadHandler } from "./define-ipc-group";
import { isObject, requireString } from "./validation";

export interface OperatorIpcDependencies {
  operator: OperatorService;
}

function parseEnabled(value: unknown): boolean {
  if (!isBoolean(value)) throw new Error("enabled must be a boolean.");
  return value;
}

function parseSaveKey(value: unknown): OperatorSaveKeyInput {
  if (!isObject(value) || !isOneOf(OPERATOR_KEY_KINDS, value.kind)) throw new Error("Invalid operator key.");
  return { kind: value.kind, value: requireString(value.value, "key", OPERATOR_KEY_LIMIT).trim() };
}

export function operatorIpcHandlers({ operator }: OperatorIpcDependencies): Pick<IpcGroupHandlers, "operator"> {
  return {
    operator: {
      status: handler(() => operator.settings()),
      setEnabled: payloadHandler(parseEnabled, (enabled) => operator.setEnabled(enabled)),
      saveKey: payloadHandler(parseSaveKey, (input) => operator.saveKey(input)),
    },
  };
}
