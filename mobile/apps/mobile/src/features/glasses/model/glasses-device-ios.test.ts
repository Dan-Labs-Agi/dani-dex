import { describe, expect, it, vi } from "vitest";
import { type GlassesIos, iosGlassesDevice, requestIosPermissions } from "./glasses-device-ios";

const phone = vi.hoisted(() => ({ bluetooth: "PoweredOn" }));

vi.mock("./glasses-device-common", () => ({
  ble: () => ({ state: async () => phone.bluetooth }),
  common: {},
  networkName: async () => "wifi",
  alertStore: () => ({}),
  phoneAudio: () => ({}),
}));
vi.mock("./glasses-storage", () => ({ glassesStorage: () => ({}) }));

const native = (mic: boolean) => ({ micGranted: () => mic, requestMic: async () => mic }) as unknown as GlassesIos;

describe("the iOS glasses device", () => {
  it("needs Bluetooth, and the microphone only when asked for it", async () => {
    phone.bluetooth = "PoweredOn";
    await expect(iosGlassesDevice(native(false)).hasPermissions(false)).resolves.toBe(true);
    await expect(iosGlassesDevice(native(false)).hasPermissions(true)).resolves.toBe(false);
    phone.bluetooth = "Unauthorized";
    await expect(requestIosPermissions(native(true))).resolves.toBe(false);
  });

  it("offers no wake word and no Clock alarm", async () => {
    const device = iosGlassesDevice(native(true));
    await expect(device.wake.open("[]")).rejects.toThrow();
    expect(device.setAlarmClock).toBeNull();
  });
});
