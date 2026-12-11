import { type ChildProcessWithoutNullStreams, spawn } from "node:child_process";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { TeachTraceStore } from "../backend/teach-trace-store";
import { InputTapService } from "./input-tap-service";

const roots: string[] = [];
afterEach(async () => {
  await Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true, force: true })));
});

// A fake helper process that prints what the Swift helper prints, then waits to be stopped.
function fake(lines: object[]): () => ChildProcessWithoutNullStreams {
  const script = `${JSON.stringify(lines.map((line) => JSON.stringify(line)))}.forEach((l) => console.log(l)); setInterval(() => {}, 1000);`;
  return () => spawn(process.execPath, ["-e", script], { stdio: ["pipe", "pipe", "pipe"] });
}

async function setup(
  lines: object[],
  platform: NodeJS.Platform = "darwin",
  frame?: (traceId: string, step: { action: string; index: number }) => Promise<void>,
) {
  const root = await mkdtemp(join(tmpdir(), "tap-"));
  roots.push(root);
  const store = new TeachTraceStore(join(root, "traces"));
  const spawnFake = fake(lines);
  const service = new InputTapService({
    store,
    helperPath: () => "fake",
    platform,
    spawn: () => spawnFake(),
    ...(frame ? { frame: frame as never } : {}),
  });
  return { store, service, root: join(root, "traces") };
}

describe("InputTapService", () => {
  it("stores steps from the helper and never the typed text", async () => {
    const { store, service, root } = await setup([
      { t: "ready" },
      { t: "click", button: "left", double: false, role: "AXTextField", label: "Guest name", app: "Any PMS" },
      { t: "text", secure: false },
      { t: "text", secure: false },
      { t: "click", button: "left", double: false, role: "AXTextField", label: "Password", app: "Any PMS" },
      { t: "text", secure: true },
      { t: "key", key: "Enter" },
    ]);
    const trace = await store.start("Sign in", "Any PMS");
    expect((await service.start(trace.id)).state).toBe("capturing");
    await new Promise((resolve) => setTimeout(resolve, 400));
    const stopped = await service.stop();
    expect(stopped.state).toBe("idle");
    const saved = await store.stop(trace.id);
    expect(saved.steps.map((step) => step.action)).toEqual(["click", "type", "click", "type", "key"]);
    expect(saved.steps[3]?.masked).toBe(true);
    expect(await readFile(join(root, `${trace.id}.json`), "utf8")).not.toMatch(/hunter|password123/u);
  });

  it("hands each recorded step to the frame recorder, in order", async () => {
    const seen: string[] = [];
    const { store, service } = await setup(
      [
        { t: "ready" },
        { t: "click", button: "left", double: false, role: "AXButton", label: "Send", app: "Any PMS" },
        { t: "key", key: "Enter" },
      ],
      "darwin",
      async (_traceId, step) => {
        seen.push(`${step.index}:${step.action}`);
      },
    );
    const trace = await store.start("File it", "Any PMS");
    await service.start(trace.id);
    await new Promise((resolve) => setTimeout(resolve, 400));
    await service.stop();
    expect(seen).toEqual(["0:click", "1:key"]);
  });

  it("reports a missing Accessibility permission", async () => {
    const { store, service } = await setup([{ t: "error", reason: "accessibility_denied" }]);
    const trace = await store.start("Denied");
    const status = await service.start(trace.id);
    expect(status.state).toBe("accessibility_denied");
    await service.stop();
  });

  it("is unsupported on Windows for now", async () => {
    const { store, service } = await setup([], "win32");
    const trace = await store.start("Windows");
    expect((await service.start(trace.id)).state).toBe("unsupported");
  });

  it("captures on Linux with the same line protocol", async () => {
    const { store, service } = await setup(
      [{ t: "ready" }, { t: "click", button: "left", double: false, x: 12, y: 34, app: "gedit", window: "Untitled" }],
      "linux",
    );
    const trace = await store.start("Linux");
    expect((await service.start(trace.id)).state).toBe("capturing");
    await new Promise((resolve) => setTimeout(resolve, 400));
    await service.stop();
    const saved = await store.get(trace.id);
    expect(saved.steps[0]).toMatchObject({ action: "click", app: "gedit", window: "Untitled", target: { x: 12, y: 34 } });
  });

  it("reports a Wayland session as unsupported with the reason", async () => {
    const { store, service } = await setup([{ t: "error", reason: "wayland_unsupported" }], "linux");
    const trace = await store.start("Wayland");
    const status = await service.start(trace.id);
    expect(status).toMatchObject({ state: "unsupported", reason: "wayland_unsupported" });
    await service.stop();
  });
});
