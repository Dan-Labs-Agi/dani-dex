import { describe, expect, it } from "vitest";
import worker from "./index";

const env = {} as Parameters<typeof worker.fetch>[1];

const call = (init: RequestInit & { origin?: string } = {}) => {
  const { origin, ...rest } = init;
  const headers = new Headers(rest.headers);
  if (origin) headers.set("origin", origin);
  return worker.fetch(new Request("https://account.example/healthz", { ...rest, headers }), env);
};

describe("the join page's cross-origin call", () => {
  it("answers the invitation page's preflight with its own origin", async () => {
    const res = await call({ method: "OPTIONS", origin: "https://dani.danlab.dev" });
    expect(res.status).toBe(204);
    expect(res.headers.get("access-control-allow-origin")).toBe("https://dani.danlab.dev");
    expect(res.headers.get("access-control-allow-headers")).toContain("authorization");
    expect(res.headers.get("vary")).toBe("origin");
  });

  it("lets the invitation page read the answer", async () => {
    const res = await call({ origin: "https://dani.danlab.dev" });
    expect(res.status).toBe(200);
    expect(res.headers.get("access-control-allow-origin")).toBe("https://dani.danlab.dev");
  });

  it("gives another site no allow, and its preflight no answer", async () => {
    const preflight = await call({ method: "OPTIONS", origin: "https://not-ours.example" });
    expect(preflight.headers.get("access-control-allow-origin")).toBeNull();
    const res = await call({ origin: "https://not-ours.example" });
    expect(res.headers.get("access-control-allow-origin")).toBeNull();
  });

  it("takes an extra origin from the worker's own setting", async () => {
    const withExtra = { ALLOWED_ORIGINS: "https://staging.dani.danlab.dev" } as typeof env;
    const res = await worker.fetch(
      new Request("https://account.example/healthz", { headers: { origin: "https://staging.dani.danlab.dev" } }),
      withExtra,
    );
    expect(res.headers.get("access-control-allow-origin")).toBe("https://staging.dani.danlab.dev");
  });

  it("leaves a request with no origin alone", async () => {
    const res = await call();
    expect(res.status).toBe(200);
    expect(res.headers.get("access-control-allow-origin")).toBeNull();
  });
});
