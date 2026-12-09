import { logEntry, serveFakeAcpAgent } from "../acp-agent";

// A stand-in for the Hermes executable. `hermes acp --version` and `hermes --version`
// print a version; every other launch serves ACP on stdio and answers each prompt.
if (process.argv.includes("--version")) {
  process.stdout.write("Hermes Agent v0.22.7\n");
  process.exit(0);
}

const MODELS = {
  availableModels: [{ modelId: "dani/auto", name: "Dani Auto" }],
  currentModelId: "dani/auto",
};
const replyMs = Number(process.env.FAKE_REPLY_MS ?? 20);
let count = 0;

serveFakeAcpAgent({
  initialize: (request, peer) =>
    peer.reply(request, {
      protocolVersion: 1,
      agentInfo: { name: "Hermes Agent", version: "0.22.7" },
      agentCapabilities: { loadSession: true, promptCapabilities: { image: true } },
      authMethods: [],
    }),
  "session/new": (request, peer) => {
    count += 1;
    peer.reply(request, { sessionId: `hermes-${process.pid}-${count}`, models: MODELS });
  },
  "session/prompt": (request, peer) => {
    const sessionId = request.params.sessionId ?? "";
    const text = (request.params.prompt ?? []).map((block) => block.text ?? "").join("\n");
    logEntry({ event: "prompt", sessionId, text });
    setTimeout(() => {
      peer.say(sessionId, "Done.");
      peer.reply(request, { stopReason: "end_turn" });
    }, replyMs);
  },
});
