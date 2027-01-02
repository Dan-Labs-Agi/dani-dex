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

const setAlarm = vi.fn(async () => undefined);
const native = (mic: boolean, alarms = false) =>
  ({
    micGranted: () => mic,
    requestMic: async () => mic,
    alarmsAvailable: () => alarms,
    setAlarm,
  }) as unknown as GlassesIos;

describe("the iOS glasses device", () => {
  it("needs Bluetooth, and the microphone only when asked for it", async () => {
    phone.bluetooth = "PoweredOn";
    await expect(iosGlassesDevice(native(false)).hasPermissions(false)).resolves.toBe(true);
    await expect(iosGlassesDevice(native(false)).hasPermissions(true)).resolves.toBe(false);
    phone.bluetooth = "Unauthorized";
    await expect(requestIosPermissions(native(true))).resolves.toBe(false);
  });

  it("sets alarms from iOS 26, and offers none before", async () => {
    expect(iosGlassesDevice(native(true)).setAlarmClock).toBeNull();
    await iosGlassesDevice(native(true, true)).setAlarmClock?.(7, 30, "Gym");
    expect(setAlarm).toHaveBeenCalledWith(7, 30, "Gym");
  });
});
