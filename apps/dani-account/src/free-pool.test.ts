import { describe, expect, it } from "vitest";
import {
  COOLDOWN_MS,
  DANI_FREE_MODEL,
  MIN_COMPLETION_TOKENS,
  type PoolMember,
  poolMembers,
  rankMembers,
  readTurns,
  recordLatency,
  replyHasContent,
  runPool,
  sanitizeCompletion,
} from "./free-pool";

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

const member = (id: string, apiKey: string | null = "k-test"): PoolMember => ({
  id,
  url: `https://${id}.test/v1/chat/completions`,
  apiKey,
  model: "auto/coding:free",
});

const answer = (text = "pool-ok") => ({
  id: "chatcmpl-1",
  object: "chat.completion",
  model: "muse-ember-1.1",
  system_fingerprint: "fp_vyn9bb4clo",
  billing: { status: "settled" },
  choices: [{ index: 0, finish_reason: "stop", message: { role: "assistant", content: text } }],
  usage: { total_tokens: 3, cost: 0, cost_details: { upstream_inference_cost: 0 } },
});

function recorder(responses: Record<string, () => Response>) {
  const seen: string[] = [];
  const fetchImpl = Object.assign(
    async (input: RequestInfo | URL) => {
      const url = String(input);
      const id = Object.keys(responses).find((key) => url.includes(key));
      if (!id) throw new Error(`unexpected url ${url}`);
      seen.push(id);
      return responses[id]();
    },
    { preconnect: () => {} },
  );
  return { seen, fetchImpl };
}

const body = { messages: [{ role: "user", content: "hi" }] };

describe("the Model 2 pool", () => {
  it("leaves a rate-limited route and answers from the next one", async () => {
    const { seen, fetchImpl } = recorder({
      "a.test": () => json({ error: { message: "slow down" } }, 429),
      "b.test": () => json(answer()),
    });
    const run = await runPool({ members: [member("a"), member("b")], body, stream: false, fetchImpl }, json);
    expect(seen).toEqual(["a.test", "b.test"]);
    expect(run.response.status).toBe(200);
    expect(run.attempts.map((attempt) => attempt.reason)).toEqual(["rate", undefined]);
  });

  it("leaves a broken route, a dead route, and a route that says nothing", async () => {
    const { seen, fetchImpl } = recorder({
      "a.test": () => json({ error: "boom" }, 500),
      "b.test": () => json({ error: "gone" }, 401),
      "c.test": () => json(answer("")),
      "d.test": () => json(answer("real answer")),
    });
    const run = await runPool(
      { members: [member("a"), member("b"), member("c"), member("d")], body, stream: false, fetchImpl },
      json,
    );
    expect(seen).toEqual(["a.test", "b.test", "c.test", "d.test"]);
    expect(run.attempts.map((attempt) => attempt.reason)).toEqual(["server", "auth", "empty", undefined]);
    await expect(run.response.json()).resolves.toMatchObject({
      choices: [{ message: { content: "real answer" } }],
    });
  });

  it("does not walk the pool for a request every route would refuse", async () => {
    const { seen, fetchImpl } = recorder({ "a.test": () => json({ error: "bad" }, 400) });
    const run = await runPool({ members: [member("a"), member("b")], body, stream: false, fetchImpl }, json);
    expect(seen).toEqual(["a.test"]);
    expect(run.response.status).toBe(400);
    const text = await run.response.text();
    expect(text).not.toMatch(/a\.test|bad/);
  });

  it("answers busy, never a route name, when nothing in the pool works", async () => {
    const { fetchImpl } = recorder({
      "a.test": () => json({}, 429),
      "b.test": () => json({}, 503),
    });
    const run = await runPool({ members: [member("a"), member("b")], body, stream: false, fetchImpl }, json);
    expect(run.response.status).toBe(503);
    const text = await run.response.text();
    expect(text).toContain("Dani Model 2 is busy");
    expect(text).not.toMatch(/freeai|kilo|muse|nemotron|openrouter/i);
  });

  it("keeps a failed route out of the next request until its cooldown ends", async () => {
    let clock = 1_000;
    const cooldowns = new Map<string, number>();
    const { seen, fetchImpl } = recorder({
      "a.test": () => json({ error: "gone" }, 401),
      "b.test": () => json(answer()),
    });
    const now = () => clock;
    await runPool({ members: [member("a"), member("b")], body, stream: false, fetchImpl, now, cooldowns }, json);
    expect(cooldowns.get("a")).toBe(1_000 + COOLDOWN_MS.auth);

    clock += 1_000;
    const second = await runPool(
      { members: [member("a"), member("b")], body, stream: false, fetchImpl, now, cooldowns },
      json,
    );
    expect(seen).toEqual(["a.test", "b.test", "b.test"]);
    expect(second.attempts[0]).toMatchObject({ memberId: "a", outcome: "skipped", reason: "cooling" });
  });

  it("never shows the route that answered", async () => {
    const { fetchImpl } = recorder({ "a.test": () => json(answer()) });
    const run = await runPool({ members: [member("a")], body, stream: false, fetchImpl }, json);
    const payload = await run.response.json<ReturnType<typeof answer> & { provider?: string }>();
    expect(payload.model).toBe(DANI_FREE_MODEL);
    expect(payload.system_fingerprint).toBeUndefined();
    expect(payload.billing).toBeUndefined();
    expect(payload.usage.cost).toBeUndefined();
    expect(payload.provider).toBeUndefined();
    expect(JSON.stringify(payload)).not.toMatch(/muse-ember|fp_|nvidia/i);
  });

  it("abandons a stream that says nothing before the client sees a byte", async () => {
    const silent = new ReadableStream({
      start(controller) {
        controller.enqueue(new TextEncoder().encode(": keep-alive\n\n"));
        controller.close();
      },
    });
    const spoken = new ReadableStream({
      start(controller) {
        const enc = new TextEncoder();
        controller.enqueue(
          enc.encode(`data: ${JSON.stringify({ model: "muse-ember-1.1", choices: [{ delta: {} }] })}\n\n`),
        );
        controller.enqueue(
          enc.encode(
            `data: ${JSON.stringify({ model: "muse-ember-1.1", choices: [{ delta: { content: "pool-ok" } }] })}\n\n`,
          ),
        );
        controller.enqueue(enc.encode("data: [DONE]\n\n"));
        controller.close();
      },
    });
    const { seen, fetchImpl } = recorder({
      "a.test": () => new Response(silent, { status: 200 }),
      "b.test": () => new Response(spoken, { status: 200 }),
    });
    const run = await runPool({ members: [member("a"), member("b")], body, stream: true, fetchImpl }, json);
    expect(seen).toEqual(["a.test", "b.test"]);
    const text = await run.response.text();
    expect(text).toContain("pool-ok");
    expect(text).toContain(`"model":"${DANI_FREE_MODEL}"`);
    expect(text).not.toMatch(/muse-ember/);
  });
});

describe("the pool's members", () => {
  it("reads the five free.ai accounts and the gateway from the environment", () => {
    const env = Object.fromEntries([1, 2, 3, 4, 5].map((n) => [`FREEAI_KEY_${n}`, `k${n}`]));
    const members = poolMembers(env);
    expect(members.filter((entry) => entry.id.startsWith("freeai-"))).toHaveLength(5);
    expect(members[0].id).toBe("kilo-1");
    expect(members.map((entry) => entry.id)).toContain("freeai-5");
  });

  it("serves only the accounts that have a key", () => {
    const members = poolMembers({ FREEAI_KEY_1: "a", FREEAI_KEY_3: "c" });
    expect(members.filter((entry) => entry.id.startsWith("freeai-")).map((entry) => entry.id)).toEqual([
      "freeai-1",
      "freeai-3",
    ]);
  });

  it("takes an explicit order", () => {
    const members = poolMembers({ FREEAI_KEY_1: "a", FREE_POOL_ORDER: "freeai-1,kilo-2" });
    expect(members.slice(0, 2).map((entry) => entry.id)).toEqual(["freeai-1", "kilo-2"]);
    expect(members).toHaveLength(5);
  });

  it("lets each lane carry its own host and model id", () => {
    const members = poolMembers({
      FREEAI_KEY_1: "a",
      FREEAI_KEY_2: "b",
      FREEA_URL_1: "https://tokenharbor.ai/v1/chat/completions",
      FREEA_MODEL_1: "deepseek-v4.1-flash:free",
      FREEAI_URL_2: "https://vaaya.ai/api/llm/v1/chat/completions",
      FREEAI_MODEL_2: "deepseek/deepseek-v4.1-flash:free",
    });
    const first = members.find((entry) => entry.id === "freeai-1");
    const second = members.find((entry) => entry.id === "freeai-2");
    expect(first?.url).toBe("https://tokenharbor.ai/v1/chat/completions");
    expect(first?.model).toBe("deepseek-v4.1-flash:free");
    expect(second?.url).toBe("https://vaaya.ai/api/llm/v1/chat/completions");
    expect(second?.model).toBe("deepseek/deepseek-v4.1-flash:free");
  });

  it("falls back to the shared relay for a lane with no override", () => {
    const members = poolMembers({ FREEAI_KEY_1: "a", FREEAI_URL: "https://relay.test/v1/chat/completions" });
    const first = members.find((entry) => entry.id === "freeai-1");
    expect(first?.url).toBe("https://relay.test/v1/chat/completions");
    expect(first?.model).toBe("auto/coding:free");
  });
});

describe("reading a reply", () => {
  it("counts a tool call as an answer", () => {
    expect(
      replyHasContent({
        choices: [{ message: { role: "assistant", content: "", tool_calls: [{ id: "t1" }] } }],
      }),
    ).toBe(true);
  });

  it("does not count an empty message as an answer", () => {
    expect(replyHasContent({ choices: [{ message: { role: "assistant", content: "  " } }] })).toBe(false);
    expect(replyHasContent({ choices: [] })).toBe(false);
  });

  it("strips reasoning blobs from a completion", () => {
    const cleaned = sanitizeCompletion({
      model: "muse-ember-1.1",
      provider: "Nvidia",
      choices: [{ message: { content: "x", reasoning_details: [{ type: "reasoning.encrypted" }] } }],
    });
    expect(cleaned.choices).toEqual([{ message: { content: "x" } }]);
  });
});

describe("the turns a pooled request may carry", () => {
  it("takes an agent turn and a tool result", () => {
    const turns = readTurns({
      messages: [
        { role: "user", content: "read the file" },
        { role: "assistant", content: null, tool_calls: [{ id: "t1", type: "function" }] },
        { role: "tool", tool_call_id: "t1", content: "file contents" },
      ],
      stream: true,
    });
    expect(turns?.stream).toBe(true);
    expect(turns?.messages).toHaveLength(3);
  });

  it("refuses an empty turn with nothing in it", () => {
    expect(readTurns({ messages: [{ role: "user", content: "  " }] })).toBeNull();
    expect(readTurns({ messages: [{ role: "wizard", content: "x" }] })).toBeNull();
    expect(readTurns({ messages: [] })).toBeNull();
  });
});

describe("the completion budget", () => {
  it("raises a small one to the floor so a reasoning route does not answer with nothing", async () => {
    const sent: { max_tokens: number }[] = [];
    const fetchImpl = Object.assign(
      async (_input: RequestInfo | URL, init?: RequestInit) => {
        sent.push(JSON.parse(String(init?.body)));
        return json(answer());
      },
      { preconnect: () => {} },
    );
    await runPool(
      {
        members: [member("a")],
        body: { messages: [{ role: "user", content: "hi" }], max_tokens: 40 },
        stream: false,
        fetchImpl,
      },
      json,
    );
    expect(sent[0]?.max_tokens).toBe(MIN_COMPLETION_TOKENS);
  });

  it("leaves a budget above the floor alone", async () => {
    const sent: { max_tokens: number }[] = [];
    const fetchImpl = Object.assign(
      async (_input: RequestInfo | URL, init?: RequestInit) => {
        sent.push(JSON.parse(String(init?.body)));
        return json(answer());
      },
      { preconnect: () => {} },
    );
    await runPool(
      {
        members: [member("a")],
        body: { messages: [{ role: "user", content: "hi" }], max_tokens: 4096 },
        stream: false,
        fetchImpl,
      },
      json,
    );
    expect(sent[0]?.max_tokens).toBe(4096);
  });
});

describe("the order the pool tries members in", () => {
  const members = () => [member("kilo-1"), member("freeai-1"), member("freeai-2")];

  it("keeps the configured order until something has been measured", () => {
    expect(rankMembers(members(), new Map()).map((entry) => entry.id)).toEqual(["kilo-1", "freeai-1", "freeai-2"]);
  });

  it("puts timed members in measured order, fastest first", () => {
    const table = new Map([
      ["kilo-1", 21_000],
      ["freeai-2", 1_400],
    ]);
    expect(rankMembers(members(), table).map((entry) => entry.id)).toEqual(["freeai-1", "freeai-2", "kilo-1"]);
  });

  it("does not demote a member nobody has timed yet", () => {
    const table = new Map([["freeai-1", 1_500]]);
    expect(rankMembers(members(), table).map((entry) => entry.id)).toEqual(["kilo-1", "freeai-2", "freeai-1"]);
  });

  it("smooths a measurement instead of jumping to the latest one", () => {
    const table = new Map([["freeai-1", 1_000]]);
    recordLatency("freeai-1", 3_000, table);
    expect(table.get("freeai-1")).toBe(2_000);
    recordLatency("freeai-1", 2_000, table);
    expect(table.get("freeai-1")).toBe(2_000);
    recordLatency("freeai-9", 800, table);
    expect(table.get("freeai-9")).toBe(800);
  });
});
