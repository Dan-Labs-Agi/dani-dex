import { OPERATOR_KEY_KINDS, OPERATOR_KEY_LIMIT, type OperatorSaveKeyInput } from "@openbot/contracts/ipc";
import { isOneOf } from "@openbot/contracts/runtime-values";
import type { OperatorService } from "../operator-service";
import { handler, type IpcGroupHandlers, payloadHandler } from "./define-ipc-group";
import { isObject, requireString } from "./validation";

export interface OperatorIpcDependencies {
  operator: OperatorService;
}

function parseSaveKey(value: unknown): OperatorSaveKeyInput {
  if (!isObject(value) || !isOneOf(OPERATOR_KEY_KINDS, value.kind)) throw new Error("Invalid operator key.");
  return { kind: value.kind, value: requireString(value.value, "key", OPERATOR_KEY_LIMIT).trim() };
}

export function operatorIpcHandlers({ operator }: OperatorIpcDependencies): Pick<IpcGroupHandlers, "operator"> {
  return {
    operator: {
      status: handler(() => operator.settings()),
      saveKey: payloadHandler(parseSaveKey, (input) => operator.saveKey(input)),
    },
  };
}
