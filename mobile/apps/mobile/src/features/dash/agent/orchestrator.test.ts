import { describe, expect, it, vi } from "vitest";
import { predict } from "./cloud-executor";
import { type Device, runTask } from "./orchestrator";

function device(actions: Array<{ type: string } & Record<string, unknown>>, overrides: Partial<Device> = {}) {
  let step = 0;
  let screen = 0;
  return {
    predict: vi.fn(async () => ({ action: actions[step++] as never, summary: "" })),
    fingerprint: vi.fn(async () => String(screen)),
    execute: vi.fn(async () => {
      screen += 1;
      return true;
    }),
    settle: vi.fn(async () => {}),
    report: vi.fn(),
    guard: vi.fn(async () => ({ kind: "allow" as const })),
    confirm: vi.fn(async () => true),
    awaitUsable: vi.fn(async () => "ready" as const),
    clock: () => 0,
    ...overrides,
  };
}

describe("agent loop", () => {
  it("acts until the model answers", async () => {
    const phone = device([{ type: "home" }, { type: "answer", text: "Done" }]);
    await expect(runTask("go", phone)).resolves.toEqual({ kind: "done", answer: "Done" });
    expect(phone.execute).toHaveBeenCalledTimes(1);
  });

  it("does nothing the owner refused, and hands payments back", async () => {
    const tap = { type: "click", x: 1, y: 1 };
    const refused = device([tap], {
      guard: async () => ({ kind: "confirm", reason: "Send?" }),
      confirm: async () => false,
    });
    await expect(runTask("send", refused)).resolves.toEqual({ kind: "stopped", reason: "You said no: Send?" });
    expect(refused.execute).not.toHaveBeenCalled();
    const paying = device([tap], { guard: async () => ({ kind: "deny", reason: "Pay", handOff: true }) });
    await expect(runTask("pay", paying)).resolves.toEqual({ kind: "handedOff", reason: "Pay" });
  });

  it("stops when the same action keeps coming", async () => {
    const tap = { type: "click", x: 1, y: 1 };
    const outcome = await runTask("loop", device([tap, tap, tap]));
    expect(outcome).toEqual({ kind: "stopped", reason: "Stuck repeating the same action" });
  });

  it("reads one tool call from the server's reply", async () => {
    const reply = {
      choices: [
        { message: { content: '<summary>Home</summary><tool_call>{"action_type":"navigate_home"}</tool_call>' } },
      ],
    };
    const send = vi.fn(async () => new Response(JSON.stringify(reply)));
    const brain = { baseUrl: "https://host/v1/", model: "", apiKey: "k" };
    await expect(predict(brain, "go home", [], "", send)).resolves.toEqual({
      action: { type: "home" },
      summary: "Home",
    });
    expect(send).toHaveBeenCalledWith("https://host/v1/chat/completions", expect.anything());
  });
});
