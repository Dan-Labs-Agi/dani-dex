import { Effect } from "effect";
import type { AgentBrowserHost } from "../../../src/backend/agent/turns/turn-lifecycle";

export type StepStatus = "pending" | "inProgress" | "completed";

export interface FakeTurn {
  steps: [string, StepStatus][];
  answer?: string;
  noAnswer?: boolean;
  delayMs?: number;
  holdUntil?: string;
  background?: string;
  later?: string;
  commands?: string[];
  files?: string[];
  fileStatus?: "failed";
  calls?: { tool: string; arguments: Record<string, string | string[] | boolean> }[];
}

export const plan = (...turns: FakeTurn[]) =>
  `<<PLAN${JSON.stringify(turns).replaceAll("<", "\\u003c").replaceAll(">", "\\u003e")}PLAN>>`;

export type Verdict =
  | { verdict: "done" | "continue" | "user" | "blocked" | "waiting"; missing?: string; delayMs?: number }
  | string;

export const verdicts = (...answers: Verdict[]) => `<<VERDICT${JSON.stringify(answers)}VERDICT>>`;

const unused = () => Effect.die(new Error("Not used by this check."));
export const browser: AgentBrowserHost = {
  listTabs: () => [],
  toolCanUseTab: () => false,
  beginTakeover: unused,
  endTakeover: () => {},
  resolveUploadTarget: unused,
  handleDynamicTool: unused,
  userControlTabFor: () => null,
  awaitUserControlRelease: unused,
  onChanged: () => () => {},
  onControlChanged: () => () => {},
  onDocumentChanged: () => () => {},
  clearControls: () => {},
  endControl: () => {},
  close: () => Effect.void,
  clearAgentSession: () => Effect.void,
  shareTab: () => undefined,
  unshareThread: () => undefined,
  agentTab: () => null,
};

async function waitFor<T>(label: string, read: () => T | null | undefined | false, timeoutMs = 20_000): Promise<T> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const value = read();
    if (value) return value;
    if (Date.now() > deadline) throw new Error(`Timed out waiting for ${label}.`);
    await new Promise((done) => setTimeout(done, 25));
  }
}

export interface LoggedTurn {
  method: string;
  threadId: string;
  turnId: string;
  note: boolean;
  text: string;
}

export { waitFor };
