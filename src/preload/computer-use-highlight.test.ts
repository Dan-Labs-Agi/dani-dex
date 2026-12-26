import type { DaniDexDesktopApi } from "@dani-dex/contracts/ipc";
import { IPC_ENDPOINTS } from "@dani-dex/contracts/ipc";
import { expect, it, vi } from "vitest";

const bridge = vi.hoisted(() => {
  vi.stubGlobal("window", { addEventListener: () => {}, location: { search: "" } });
  const api: { current: DaniDexDesktopApi | null } = { current: null };
  return { api, listeners: new Map<string, Set<(event: null, payload: unknown) => void>>() };
});
vi.mock("electron", () => ({
  contextBridge: {
    exposeInMainWorld: (_name: string, api: DaniDexDesktopApi) => {
      bridge.api.current = api;
    },
  },
  webUtils: {},
  ipcRenderer: {
    on: (channel: string, callback: (event: null, payload: unknown) => void) => {
      const listeners = bridge.listeners.get(channel) ?? new Set();
      listeners.add(callback);
      bridge.listeners.set(channel, listeners);
    },
    removeListener: (channel: string, callback: (event: null, payload: unknown) => void) =>
      bridge.listeners.get(channel)?.delete(callback),
  },
}));

import "./index";

const send = (payload: unknown) => {
  for (const handler of bridge.listeners.get(IPC_ENDPOINTS.computerUse.highlightPlacement.channel) ?? [])
    handler(null, payload);
};

const highlighted = {
  x: 10,
  y: 20,
  width: 800,
  height: 600,
  cornerRadius: 12,
  windowTitle: "Notes",
  covered: [{ x: 100, y: 200, width: 300, height: 400 }],
};

const cursor = { cursorId: "main", agentId: "one", name: "Ada", color: "#aabbcc", action: "click", x: 40, y: 60 };

const placement = { window: highlighted, cursors: [cursor, { ...cursor, agentId: "two", name: "Bo" }] };

it("delivers a placement and refuses one that is not a placement", () => {
  if (!bridge.api.current) throw new Error("The preload API was not exposed.");
  const drawn = vi.fn();
  const stop = bridge.api.current.computerUse.onHighlightPlacement(drawn);

  send(placement);
  expect(drawn).toHaveBeenCalledWith(placement);

  for (const refused of [
    { ...placement, window: { ...highlighted, width: "wide" } },
    { ...placement, window: { ...highlighted, windowTitle: undefined } },
    { ...placement, window: { ...highlighted, covered: {} } },
    { ...placement, window: { ...highlighted, covered: [{ x: 100, y: 200, width: 300 }] } },
    { ...placement, cursors: null },
    { ...placement, cursors: [{ ...cursor, x: undefined }] },
    { ...placement, cursors: [{ ...cursor, agentId: undefined }] },
    { ...placement, cursors: [{ ...cursor, action: "type" }] },
    { ...placement, cursors: [{ ...cursor, color: "url(https://example.com)" }] },
  ])
    expect(() => send(refused)).toThrow("Invalid Computer Use highlight placement.");
  expect(drawn).toHaveBeenCalledTimes(1);

  send({ window: null, cursors: [cursor] });
  expect(drawn).toHaveBeenLastCalledWith({ window: null, cursors: [cursor] });

  stop();
  send(placement);
  expect(drawn).toHaveBeenCalledTimes(2);
});
