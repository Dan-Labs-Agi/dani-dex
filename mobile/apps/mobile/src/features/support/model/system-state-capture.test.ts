import { beforeEach, expect, it, vi } from "vitest";

const ask = vi.hoisted(() => vi.fn(async () => ({ granted: true })));
const listeners = vi.hoisted(() => new Map<string, (state: string) => void>());

vi.mock("expo-camera", () => ({ Camera: { getCameraPermissionsAsync: ask } }));
vi.mock("expo-file-system", () => ({ Paths: { availableDiskSpace: 0 } }));
vi.mock("expo-notifications", () => ({ getPermissionsAsync: ask }));
vi.mock("react-native", () => ({
  AppState: { addEventListener: (name: string, listener: (state: string) => void) => listeners.set(name, listener) },
}));
vi.mock("@/shared/lib/speech-recognition", () => ({ speechRecognition: undefined }));

beforeEach(() => {
  vi.resetModules();
  vi.stubGlobal("requestIdleCallback", (run: () => void) => run());
  listeners.clear();
  ask.mockClear();
});

it("asks for no permission while the app is loading", async () => {
  const { installSystemState, startSystemState } = await import("./system-state-capture");
  installSystemState();
  listeners.get("change")?.("active");
  expect(ask).not.toHaveBeenCalled();

  startSystemState();
  startSystemState();
  expect(ask).toHaveBeenCalledTimes(2);
});

it("asks again when the app comes back", async () => {
  const { installSystemState, startSystemState } = await import("./system-state-capture");
  installSystemState();
  startSystemState();
  listeners.get("change")?.("background");
  expect(ask).toHaveBeenCalledTimes(2);
  listeners.get("change")?.("active");
  expect(ask).toHaveBeenCalledTimes(4);
});
