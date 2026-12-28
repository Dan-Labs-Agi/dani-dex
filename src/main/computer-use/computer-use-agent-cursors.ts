import type { AgentCursorAction } from "@dani-dex/contracts/ipc";
import type { Point } from "electron";
import type { AgentCursors } from "../agent-cursors/agent-cursors";
import { pointerOnDesktop } from "./computer-use-target-window";
import type { AgentPointer } from "./cua-driver-action-tap";

const CURSOR_ID = "computer-use";

const CURSOR_ACTIONS: Readonly<Record<string, AgentCursorAction>> = {
  move_cursor: "move",
  scroll: "scroll",
  drag: "drag",
};

export function recordAgentPointers(
  cursors: AgentCursors,
  pointers: readonly AgentPointer[],
  windows: unknown,
  toDesktop: (point: Point) => Point,
): void {
  for (const { agentId, tool, at, pointer } of pointers) {
    const point = pointer && pointerOnDesktop(pointer, windows);
    cursors.record({
      type: "moved",
      agentId,
      cursorId: CURSOR_ID,
      action: CURSOR_ACTIONS[tool] ?? "click",
      point: point && toDesktop(point),
      at,
    });
  }
}
