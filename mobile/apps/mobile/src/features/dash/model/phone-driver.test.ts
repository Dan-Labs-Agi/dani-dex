import { describe, expect, it, vi } from "vitest";
import { element } from "../agent/elements";
import { screenInfo } from "../agent/screen-info";
import type { DashPhone } from "./dash-native";
import { GEMINI_WIRE, PhoneDriver, RepeatTaps } from "./phone-driver";

const send = element("Send", 800, 900, 1000, 1000);
const wifi = element("Wi-Fi", 0, 100, 1000, 200);
const seen = { window: 3, elements: [wifi, send] };

function setup(overrides: Partial<DashPhone> = {}, texts = ["Settings"]) {
  const phone = {
    state: vi.fn(async () => ({ window: 3, locked: false, field: false, app: "com.app", sinceFillMs: null })),
    look: vi.fn(async () => ({
      window: 3,
      field: false,
      elements: [wifi, send],
      info: screenInfo("com.app", texts),
    })),
    touchedAt: vi.fn(async (_x: number, y: number) => ({
      label: y > 800 ? "Send" : "Wi-Fi",
      place: "button" as const,
    })),
    execute: vi.fn(async () => true),
    confirm: vi.fn(async () => false),
    announce: vi.fn(async () => undefined),
    ...overrides,
  };
  const driver = new PhoneDriver(phone as unknown as DashPhone, { send: vi.fn(), finish: vi.fn() });
  return { phone, driver };
}

describe("phone driver", () => {
  it("moves a tap onto the button it names", async () => {
    const { phone, driver } = setup();
    await expect(driver.act({ type: "click", x: 10, y: 10 }, "Open Wi-Fi", "Wi-Fi", seen)).resolves.toBeNull();
    expect(phone.execute).toHaveBeenCalledWith(JSON.stringify({ type: "click", x: 500, y: 150 }));
  });

  it("does not send without the owner's OK", async () => {
    const { phone, driver } = setup();
    await expect(driver.act({ type: "click", x: 900, y: 950 }, "Send it", "Send", seen)).resolves.toBe(
      "The owner said no",
    );
    expect(phone.confirm).toHaveBeenCalledOnce();
    expect(phone.execute).not.toHaveBeenCalled();
  });

  it("never taps on a payment screen or a locked phone", async () => {
    const paying = setup({}, ["Enter UPI PIN"]);
    await expect(paying.driver.act({ type: "click", x: 500, y: 150 }, "", "Wi-Fi", seen)).resolves.toContain("payment");
    const locked = setup({
      state: vi.fn(async () => ({ window: -1, locked: true, field: false, app: null, sinceFillMs: null })),
    });
    await expect(locked.driver.act({ type: "click", x: 500, y: 150 }, "", "", seen)).resolves.toContain("locked");
    expect(paying.phone.execute).not.toHaveBeenCalled();
    expect(locked.phone.execute).not.toHaveBeenCalled();
  });

  it("refuses to act on a picture of another screen, but can leave it", async () => {
    const { phone, driver } = setup();
    const old = { ...seen, window: 2 };
    await expect(driver.act({ type: "click", x: 500, y: 150 }, "", "Wi-Fi", old)).resolves.toContain("screen changed");
    expect(phone.execute).not.toHaveBeenCalled();
    await expect(driver.act({ type: "back" }, "", "", old)).resolves.toBeNull();
  });

  it("sends a typed task with the first screen and reports when the model gives up", async () => {
    const { phone } = setup({ screenshot: vi.fn(async () => "jpeg"), settle: vi.fn(async () => undefined) });
    const host = { send: vi.fn(), finish: vi.fn() };
    const driver = new PhoneDriver(phone as unknown as DashPhone, host, GEMINI_WIRE, "Turn on Wi-Fi");
    const watching = driver.start();
    await vi.waitFor(() => expect(host.send.mock.calls.flat().join()).toContain("Turn on Wi-Fi"));
    driver.queue({ type: "call", id: "1", name: "finish", args: { success: false, summary: "No Wi-Fi switch" } });
    await vi.waitFor(() => expect(host.finish).toHaveBeenCalledWith(false, "No Wi-Fi switch"));
    driver.close();
    await watching;
  });

  it("holds back the first repeat of a tap", () => {
    const taps = new RepeatTaps();
    const args = { x: 100, y: 100, button: "Wi-Fi" };
    expect(taps.holdBack("tap", args)).toBe(false);
    expect(taps.holdBack("tap", { ...args, x: 110 })).toBe(true);
    expect(taps.holdBack("tap", args)).toBe(false);
  });
});
