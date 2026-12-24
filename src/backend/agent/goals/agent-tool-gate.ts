import {
  type AgentApprovalKind,
  type AgentMode,
  type AgentSummary,
  workspaceAccessEnforced,
} from "@dani-dex/contracts/ipc";
import { createDaniDexLogger } from "@dani-dex/logging";
import { toolCallsAreGated } from "../../providers/hermes/hermes-settings";
import type { AgentStore } from "../../stores/agent-store";
import type { ConversationRuntime } from "../conversation/conversation-runtime";
import { providerForAgent } from "../conversation/thread-items";
import { workspaceWritableRoots } from "../instructions/workspace-sandbox";
import type { ApprovalAutomationPolicy } from "./approval-automation";
import {
  asksFirst,
  engineQuestions,
  gatedTool,
  type ToolCall,
  type ToolGateAgent,
  type ToolVerdict,
  writesInside,
} from "./tool-gate";

const logger = createDaniDexLogger("agent-service");
const SEEN_QUESTIONS_LIMIT = 200;

export interface EngineRequest {
  kind: AgentApprovalKind;
  command: string | null;
  writePaths: readonly string[];
}

export interface AgentToolGateOptions {
  store: Pick<AgentStore, "get" | "list" | "sharedRoot">;
  conversation: () => Pick<ConversationRuntime, "agentForThread" | "ensureSnapshot">;
  policy: ApprovalAutomationPolicy | undefined;
  stateDirectory: string | undefined;
}

export class AgentToolGate {
  readonly #store: AgentToolGateOptions["store"];
  readonly #conversation: AgentToolGateOptions["conversation"];
  readonly #policy: ApprovalAutomationPolicy | undefined;
  readonly #stateDirectory: string | undefined;
  readonly #seenQuestions = new Set<string>();

  constructor({ store, conversation, policy, stateDirectory }: AgentToolGateOptions) {
    this.#store = store;
    this.#conversation = conversation;
    this.#policy = policy;
    this.#stateDirectory = stateDirectory;
  }

  decide(call: ToolCall): ToolVerdict {
    const verdict = this.#verdict(call);
    if (verdict.decision !== "deny") this.#rememberQuestions(call);
    return verdict;
  }

  answersEngine(agentId: string, { kind, command, writePaths }: EngineRequest): boolean {
    const agent = this.#store.get(agentId);
    if (!agent) return false;
    const gated = this.#gateAgent(agent);
    if (gated.mode === "yolo")
      return kind === "file-change" || (kind === "command" && this.#seenQuestions.has(comparable(command ?? "")));
    return gated.mode === "auto" && kind === "file-change" && writesInside(gated, writePaths);
  }

  #mode(agent: AgentSummary): AgentMode {
    const mode = this.#policy?.mode?.(agent.id) ?? "bypass";
    if (workspaceAccessEnforced(agent) && mode !== "plan") return "bypass";
    return mode === "yolo" && !toolCallsAreGated(providerForAgent(agent), process.env, this.#stateDirectory)
      ? "auto"
      : mode;
  }

  #gateAgent(agent: AgentSummary): ToolGateAgent {
    return {
      mode: this.#mode(agent),
      workspacePath: agent.workspacePath,
      roots: workspaceWritableRoots(agent, this.#store.sharedRoot),
    };
  }

  #verdict(call: ToolCall): ToolVerdict {
    const agentId = this.#conversation().agentForThread(call.threadId);
    const agent = agentId === undefined ? undefined : this.#store.get(agentId);
    if (!agent) {
      const mode = this.#modeOfEveryAgent();
      logger.info("A tool call came from a session without an agent.", {
        threadId: call.threadId,
        tool: call.name,
        mode,
      });
      return gatedTool({ mode, workspacePath: this.#store.sharedRoot, roots: [] }, call);
    }
    const request = this.#conversation()
      .ensureSnapshot(agent.id, call.threadId)
      .messages.findLast((message) => message.author === "user");
    return gatedTool({ ...this.#gateAgent(agent), asksFirst: asksFirst(request?.text ?? "") }, call);
  }

  #modeOfEveryAgent(): AgentMode {
    const modes = new Set(this.#store.list().map((agent) => this.#mode(agent)));
    modes.delete("bypass");
    if (modes.size === 0) return "bypass";
    modes.delete("yolo");
    return modes.size === 0 ? "yolo" : "ask";
  }

  #rememberQuestions(call: ToolCall): void {
    for (const question of engineQuestions(call.name, call.input)) {
      const text = comparable(question);
      if (!text) continue;
      this.#seenQuestions.delete(text);
      this.#seenQuestions.add(text);
    }
    for (const text of this.#seenQuestions) {
      if (this.#seenQuestions.size <= SEEN_QUESTIONS_LIMIT) return;
      this.#seenQuestions.delete(text);
    }
  }
}

function comparable(question: string): string {
  return question
    .trim()
    .replace(/(?<!&)&$/u, "")
    .trimEnd();
}
