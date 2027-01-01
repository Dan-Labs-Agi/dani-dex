import { type ChildProcessWithoutNullStreams, spawn } from "node:child_process";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { TeachTraceStore } from "../../backend/teach/teach-trace-store";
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
  screens?: NonNullable<ConstructorParameters<typeof InputTapService>[0]["screens"]>,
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
    ...(screens ? { screens } : {}),
  });
  return { store, service, root: join(root, "traces") };
}

describe("InputTapService", () => {
  it("saves observed screens alongside the action trace when it finishes", async () => {
    const screens = {
      start: vi.fn(),
      stop: vi.fn(() => [{ at: Date.now(), app: "Notes", title: "Checklist", rows: [] }]),
    };
    const { store, service } = await setup(
      [{ t: "ready" }, { t: "click", button: "left", x: 20, y: 30, app: "Notes" }],
      "linux",
      screens,
    );
    const trace = await store.start("Check off an item");
    expect((await service.start(trace.id)).state).toBe("capturing");
    await vi.waitFor(() => expect(service.status().steps).toBe(1));
    const saved = await service.finish(trace.id);
    expect(screens.start).toHaveBeenCalledOnce();
    expect(screens.stop).toHaveBeenCalledWith(true);
    expect(saved).toMatchObject({ status: "ready", steps: [{ action: "click" }], screens: [{ title: "Checklist" }] });
    expect(await store.get(trace.id)).toEqual(saved);
  });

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
    await vi.waitFor(() => expect(service.status().steps).toBe(5));
    const stopped = await service.stop();
    expect(stopped.state).toBe("idle");
    const saved = await store.stop(trace.id);
    expect(saved.steps.map((step) => step.action)).toEqual(["click", "type", "click", "type", "key"]);
    expect(saved.steps[3]?.masked).toBe(true);
    expect(await readFile(join(root, `${trace.id}.json`), "utf8")).not.toMatch(/hunter|password123/u);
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
    await vi.waitFor(() => expect(service.status().steps).toBe(1));
    await service.stop();
    const saved = await store.get(trace.id);
    expect(saved.steps[0]).toMatchObject({
      action: "click",
      app: "gedit",
      window: "Untitled",
      target: { x: 12, y: 34 },
    });
  });

  // Windows has no SIGTERM: child.kill terminates the helper outright, so it never reaches the
  // handler that writes its last action. The service does the same thing there, which means the final
  // action of a Windows capture is lost until the helper has a stop it can answer.
  it.skipIf(process.platform === "win32")(
    "saves the last action when the helper writes it during shutdown",
    async () => {
      const root = await mkdtemp(join(tmpdir(), "tap-"));
      roots.push(root);
      const store = new TeachTraceStore(root);
      const service = new InputTapService({
        store,
        platform: "linux",
        helperPath: () => "fake",
        spawn: () =>
          spawn(
            process.execPath,
            [
              "-e",
              `
          process.on("SIGTERM", () => {
            console.log(JSON.stringify({ t: "click", label: "OK", app: "Notes", window: "Confirm" }));
            process.exitCode = 0;
            clearInterval(hold);
          });
          const hold = setInterval(() => {}, 1000);
          console.log(JSON.stringify({ t: "ready" }));
        `,
            ],
            { stdio: ["pipe", "pipe", "pipe"] },
          ),
      });
      const trace = await store.start("Dismiss a dialog");
      expect(await service.start(trace.id)).toMatchObject({ state: "capturing", steps: 0 });
      expect((await service.finish(trace.id)).steps).toMatchObject([
        { action: "click", app: "Notes", window: "Confirm", target: { label: "OK" } },
      ]);
    },
  );

  it("reports a Wayland session as unsupported with the reason", async () => {
    const { store, service } = await setup([{ t: "error", reason: "wayland_unsupported" }], "linux");
    const trace = await store.start("Wayland");
    const status = await service.start(trace.id);
    expect(status).toMatchObject({ state: "unsupported", reason: "wayland_unsupported" });
    await service.stop();
  });

  it("uses the Wayland text event target instead of the previous click without storing input", async () => {
    const edit = {
      t: "text",
      app: "Editor",
      window: "Note",
      role: "entry",
      label: "Title",
      secure: false,
      value: "not stored",
    };
    const { store, service } = await setup(
      [{ t: "ready" }, { t: "click", label: "Open", app: "Notes" }, edit, edit],
      "linux",
    );
    const trace = await store.start("Edit a note");
    await service.start(trace.id);
    await vi.waitFor(() => expect(service.status().steps).toBe(2));
    const saved = await service.finish(trace.id);
    expect(saved.steps[1]).toMatchObject({
      action: "type",
      app: "Editor",
      window: "Note",
      target: { role: "entry", label: "Title" },
    });
    expect(saved.steps[1]).not.toHaveProperty("value");
    expect(saved.steps).toHaveLength(2);
  });
});
