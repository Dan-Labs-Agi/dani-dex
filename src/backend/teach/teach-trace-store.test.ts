import { mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { MAX_TEACH_STEPS, SECRET_PLACEHOLDER, TeachTraceStore } from "./teach-trace-store";

const roots: string[] = [];
afterEach(async () => {
  await Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true, force: true })));
});
async function store(): Promise<{ store: TeachTraceStore; root: string }> {
  const root = await mkdtemp(join(tmpdir(), "teach-"));
  roots.push(root);
  return { store: new TeachTraceStore(join(root, "traces")), root: join(root, "traces") };
}

describe("TeachTraceStore", () => {
  it("records steps in order and finishes", async () => {
    const { store: s } = await store();
    const trace = await s.start("Check in a guest", "Any PMS");
    await s.append(trace.id, { action: "click", app: "Any PMS", target: { role: "button", label: "Check in" } });
    await s.append(trace.id, {
      action: "type",
      target: { role: "textbox", label: "Guest name" },
      value: "Ada Lovelace",
    });
    const done = await s.stop(trace.id);
    expect(done.status).toBe("ready");
    expect(done.steps.map((step) => step.index)).toEqual([0, 1]);
    expect(done.steps[1]?.value).toBe("Ada Lovelace");
    expect((await s.list())[0]).toMatchObject({ name: "Check in a guest", stepCount: 2, status: "ready" });
  });

  it("never writes a secret to disk", async () => {
    const { store: s, root } = await store();
    const trace = await s.start("Sign in");
    await s.append(trace.id, {
      action: "type",
      target: { role: "textbox", label: "Password" },
      value: "hunter2-very-secret",
    });
    await s.append(trace.id, {
      action: "type",
      target: { role: "textbox", label: "Card" },
      value: "4242 4242 4242 4242",
    });
    await s.append(trace.id, {
      action: "type",
      target: { role: "textbox", label: "Verification code" },
      value: "918273",
    });
    const saved = (await s.get(trace.id)).steps;
    expect(saved.every((step) => step.masked && step.value === SECRET_PLACEHOLDER)).toBe(true);
    for (const file of await readdir(root)) {
      const text = await readFile(join(root, file), "utf8");
      expect(text).not.toContain("hunter2");
      expect(text).not.toContain("4242");
      expect(text).not.toContain("918273");
    }
  });

  it("refuses steps after stop, past the step limit, and bad ids", async () => {
    const { store: s } = await store();
    const trace = await s.start("Many");
    for (let i = 0; i < MAX_TEACH_STEPS; i += 1) await s.append(trace.id, { action: "wait" });
    await expect(s.append(trace.id, { action: "wait" })).rejects.toThrow("too many steps");
    await s.stop(trace.id);
    await expect(s.append(trace.id, { action: "wait" })).rejects.toThrow("finished");
    await expect(s.get("../etc/passwd")).rejects.toThrow("does not exist");
    await s.remove(trace.id);
    expect(await s.list()).toEqual([]);
  });
});
