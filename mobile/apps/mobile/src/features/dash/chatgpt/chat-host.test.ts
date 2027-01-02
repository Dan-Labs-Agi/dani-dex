import { describe, expect, it, vi } from "vitest";
import { createChatHost } from "./chat-host";

const settle = () => new Promise((resolve) => globalThis.setTimeout(resolve, 10));

function setup() {
  const phone = { send: vi.fn(), activate: vi.fn(), dispatch: vi.fn(async () => true), close: vi.fn() };
  return { phone, host: createChatHost(phone) };
}

describe("ChatGPT host", () => {
  it("starts listening once the service confirms the same session", async () => {
    const { phone, host } = setup();
    host.receive({ type: "start", value: "s1" });
    host.receive({ type: "event", value: JSON.stringify({ type: "session.created", session: { id: "s1" } }) });
    await settle();
    expect(phone.activate).toHaveBeenCalledOnce();
    expect(phone.close).not.toHaveBeenCalled();
    host.close();
  });

  it("reports a refused account before the session starts", async () => {
    const { phone, host } = setup();
    host.receive({ type: "start", value: "s1" });
    const error = { type: "error", error: { code: "skydive_not_enabled", message: "access denied" } };
    host.receive({ type: "event", value: JSON.stringify(error) });
    await settle();
    expect(phone.close).toHaveBeenCalledWith(true, true, expect.stringContaining("skydive_not_enabled"));
  });
});
