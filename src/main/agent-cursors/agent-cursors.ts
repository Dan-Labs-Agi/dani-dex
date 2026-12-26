import type { AgentCursor, AgentCursorAction } from "@dani-dex/contracts/ipc";
import type { Point } from "electron";

export type AgentCursorEvent =
  | { type: "turn-started"; agentId: string; turnId: string; at: number }
  | { type: "turn-ended"; agentId: string; turnId: string }
  | {
      type: "moved";
      agentId: string;
      cursorId: string;
      action: AgentCursorAction;
      point: Point | null;
      at: number;
    };

export interface AgentCursorIdentity {
  name: string;
  color: string;
}

interface AgentCursorState {
  turns: Map<string, number>;
  cursors: Map<string, { action: AgentCursorAction; point: Point }>;
}

export class AgentCursors {
  readonly #identify: (agentId: string) => AgentCursorIdentity | null;
  readonly #agents = new Map<string, AgentCursorState>();

  constructor(identify: (agentId: string) => AgentCursorIdentity | null) {
    this.#identify = identify;
  }

  record(event: AgentCursorEvent): void {
    const agent = this.#agents.get(event.agentId);
    if (event.type === "turn-started") {
      if (agent) agent.turns.set(event.turnId, event.at);
      else this.#agents.set(event.agentId, { turns: new Map([[event.turnId, event.at]]), cursors: new Map() });
      return;
    }
    if (!agent) return;
    if (event.type === "turn-ended") {
      agent.turns.delete(event.turnId);
      if (agent.turns.size === 0) this.#agents.delete(event.agentId);
      return;
    }
    if (event.at < Math.min(...agent.turns.values())) return;
    if (event.point) agent.cursors.set(event.cursorId, { action: event.action, point: event.point });
    else agent.cursors.delete(event.cursorId);
  }

  list(): AgentCursor[] {
    return [...this.#agents].flatMap(([agentId, { cursors }]) => {
      const identity = cursors.size > 0 ? this.#identify(agentId) : null;
      if (!identity) return [];
      return [...cursors].map(([cursorId, { action, point }]) => ({
        cursorId,
        agentId,
        name: identity.name,
        color: identity.color,
        action,
        x: point.x,
        y: point.y,
      }));
    });
  }
}
