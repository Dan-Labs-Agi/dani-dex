import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { type AcpHandler, logEntry, serveFakeAcpAgent } from "../acp-agent";

interface Step {
  say?: string;
  fail?: { code: number; message: string };
  exit?: boolean;
  replyStop?: string;
}

const scenario: Step[] = JSON.parse(readFileSync(process.env.FAKE_SCENARIO ?? "", "utf8"));
const prompts = new Map<string, number>();

const session: AcpHandler = (request, peer) => {
  if (request.method === "session/new") peer.reply(request, { sessionId: randomUUID() });
  else peer.reply(request, {});
};

serveFakeAcpAgent({
  initialize: (request, peer) =>
    peer.reply(request, {
      protocolVersion: 1,
      agentInfo: { name: "fake", title: "recovery", version: "1.0.0" },
      agentCapabilities: { loadSession: true, sessionCapabilities: { resume: {} } },
    }),
  "session/new": session,
  "session/load": session,
  "session/resume": session,
  "session/prompt": (request, peer) => {
    const sessionId = request.params.sessionId ?? "";
    const text = (request.params.prompt ?? []).map((block) => block.text ?? "").join("");
    const index = prompts.get(sessionId) ?? 0;
    prompts.set(sessionId, index + 1);
    logEntry({ sessionId, index, modelId: request.params.modelId ?? null, text });
    const step = scenario[Math.min(index, scenario.length - 1)] ?? {};
    if (step.say) peer.say(sessionId, step.say);
    if (step.exit) {
      process.stdout.write(
        `${JSON.stringify({ jsonrpc: "2.0", method: "session/update", params: { sessionId, update: { sessionUpdate: "agent_message_chunk", content: { type: "text", text: "" } } } })}\n`,
      );
      setTimeout(() => process.exit(1), 20);
      return;
    }
    if (step.fail) {
      peer.fail(request, { code: step.fail.code, message: step.fail.message });
      return;
    }
    peer.reply(request, { stopReason: step.replyStop ?? "end_turn" });
  },
});
