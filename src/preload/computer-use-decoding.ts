import {
  AGENT_CURSOR_ACTIONS,
  type AgentCursor,
  COMPUTER_USE_STATUSES,
  type ComputerUseCoveredArea,
  type ComputerUseHighlightedWindow,
  type ComputerUseHighlightPlacement,
  type ComputerUsePermission,
  type ComputerUsePermissionApp,
  type ComputerUseState,
} from "@dani-dex/contracts/ipc";
import { isDynamicRecord, isOneOf, isString } from "@dani-dex/contracts/runtime-values";

export function decodeComputerUseState(value: unknown): ComputerUseState {
  if (
    !isDynamicRecord(value) ||
    !isOneOf(COMPUTER_USE_STATUSES, value.status) ||
    !Array.isArray(value.permissions) ||
    (value.message !== null && !isString(value.message))
  ) {
    throw new Error("Invalid Computer Use state.");
  }
  return {
    status: value.status,
    permissions: value.permissions.map(decodeComputerUsePermission),
    message: value.message,
  };
}

const CURSOR_COLOR = /^#[0-9a-f]{6}$/iu;

function decodeAgentCursor(value: unknown): AgentCursor {
  if (
    !isDynamicRecord(value) ||
    !isString(value.cursorId) ||
    !isString(value.agentId) ||
    !isString(value.name) ||
    !isString(value.color) ||
    !CURSOR_COLOR.test(value.color) ||
    !isOneOf(AGENT_CURSOR_ACTIONS, value.action) ||
    typeof value.x !== "number" ||
    typeof value.y !== "number"
  ) {
    throw new Error("Invalid Computer Use highlight placement.");
  }
  const { cursorId, agentId, name, color, action, x, y } = value;
  return { cursorId, agentId, name, color, action, x, y };
}

export function decodeComputerUseHighlightPlacement(value: unknown): ComputerUseHighlightPlacement {
  if (!isDynamicRecord(value) || !Array.isArray(value.cursors)) {
    throw new Error("Invalid Computer Use highlight placement.");
  }
  return {
    window: value.window === null ? null : decodeHighlightedWindow(value.window),
    cursors: value.cursors.map(decodeAgentCursor),
  };
}

function decodeHighlightedWindow(value: unknown): ComputerUseHighlightedWindow {
  if (
    !isDynamicRecord(value) ||
    typeof value.x !== "number" ||
    typeof value.y !== "number" ||
    typeof value.width !== "number" ||
    typeof value.height !== "number" ||
    typeof value.cornerRadius !== "number" ||
    typeof value.windowTitle !== "string" ||
    !Array.isArray(value.covered)
  ) {
    throw new Error("Invalid Computer Use highlight placement.");
  }
  return {
    x: value.x,
    y: value.y,
    width: value.width,
    height: value.height,
    cornerRadius: value.cornerRadius,
    windowTitle: value.windowTitle,
    covered: value.covered.map(decodeComputerUseCoveredArea),
  };
}

function decodeComputerUseCoveredArea(value: unknown): ComputerUseCoveredArea {
  if (
    !isDynamicRecord(value) ||
    typeof value.x !== "number" ||
    typeof value.y !== "number" ||
    typeof value.width !== "number" ||
    typeof value.height !== "number"
  ) {
    throw new Error("Invalid Computer Use highlight placement.");
  }
  return { x: value.x, y: value.y, width: value.width, height: value.height };
}

export function decodeComputerUsePermissionApp(value: unknown): ComputerUsePermissionApp | null {
  if (value === null) return null;
  if (
    !isDynamicRecord(value) ||
    !isString(value.name) ||
    (value.iconDataUrl !== null && !isString(value.iconDataUrl))
  ) {
    throw new Error("Invalid Computer Use application.");
  }
  return { name: value.name, iconDataUrl: value.iconDataUrl };
}

function decodeComputerUsePermission(value: unknown): ComputerUsePermission {
  if (
    !isDynamicRecord(value) ||
    !isOneOf(["screen-recording", "accessibility"] as const, value.id) ||
    typeof value.granted !== "boolean"
  ) {
    throw new Error("Invalid Computer Use permission.");
  }
  return { id: value.id, granted: value.granted };
}
