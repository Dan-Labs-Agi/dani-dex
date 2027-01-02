import { beforeEach, describe, expect, it, vi } from "vitest";
import { deleteSecret, fillSecret, saveSecret, type VaultError, vaultEntries } from "./vault";

const store = vi.hoisted(() => new Map<string, string>());
const native = vi.hoisted(() => ({
  legacyVault: vi.fn((): { index: string; values: Record<string, string> } | null => null),
  forgetLegacyVault: vi.fn(),
  vaultSeal: vi.fn((value: string): string | null => `sealed(${value.length})`),
  vaultFill: vi.fn(async () => true),
  ios: undefined as undefined | { vaultFill: ReturnType<typeof vi.fn> },
}));

vi.mock("expo-secure-store", () => ({
  WHEN_UNLOCKED_THIS_DEVICE_ONLY: 1,
  getItem: (key: string) => store.get(key) ?? null,
  setItem: (key: string, value: string) => void store.set(key, value),
  deleteItemAsync: async (key: string) => void store.delete(key),
}));
vi.mock("./native-module", () => ({ native }));

const problem = (run: () => unknown) => {
  try {
    run();
  } catch (error) {
    return (error as VaultError).problem;
  }
  return null;
};

beforeEach(() => {
  store.clear();
  native.legacyVault.mockReturnValue(null);
  native.vaultFill.mockClear();
  native.ios = undefined;
});

describe("vault", () => {
  it("moves the Kotlin vault over once, still sealed", async () => {
    const index = JSON.stringify([{ id: "wifi", label: "Wifi", kind: "WIFI", apps: ["com.android.settings"] }]);
    native.legacyVault.mockReturnValueOnce({ index, values: { wifi: "blob" } });
    expect(vaultEntries().map((entry) => entry.id)).toEqual(["wifi"]);
    expect(native.forgetLegacyVault).toHaveBeenCalledOnce();
    expect(await fillSecret("wifi")).toBe(true);
    expect(native.vaultFill).toHaveBeenCalledWith("wifi", "blob", ["com.android.settings"]);
  });

  it("stores only the sealed value, under a unique id", async () => {
    saveSecret(" Home Wi-Fi ", "WIFI", ["a"], "hunter22");
    expect(saveSecret("Home Wi-Fi", "WIFI", ["a"], "x").id).toBe("home_wi_fi_2");
    expect([...store.values()].join()).not.toContain("hunter22");
    await deleteSecret("home_wi_fi");
    expect(vaultEntries().map((entry) => entry.id)).toEqual(["home_wi_fi_2"]);
    expect(await fillSecret("home_wi_fi")).toBe(false);
  });

  it("refuses payment secrets, missing fields and a locked vault", () => {
    expect(problem(() => saveSecret("My UPI PIN", "NOTE", ["a"], "1"))).toBe("payment");
    expect(problem(() => saveSecret("Mail", "LOGIN", ["a"], ""))).toBe("empty");
    expect(problem(() => saveSecret("Mail", "LOGIN", [], "1"))).toBe("apps");
    native.vaultSeal.mockReturnValueOnce(null);
    expect(problem(() => saveSecret("Mail", "LOGIN", ["a"], "1"))).toBe("locked");
    expect(vaultEntries()).toEqual([]);
  });

  it("names the secret in the question that iOS asks for each fill", async () => {
    native.ios = { vaultFill: vi.fn(async () => false) };
    const { id } = saveSecret("Home Wi-Fi", "WIFI", ["Settings"], "hunter22");
    expect(await fillSecret(id)).toBe(false);
    expect(native.ios.vaultFill).toHaveBeenCalledWith("Home Wi-Fi", "sealed(8)");
    expect(native.vaultFill).not.toHaveBeenCalled();
  });

  it("refuses a secret that the iPhone's keyboard control can't type", () => {
    native.ios = { vaultFill: vi.fn() };
    for (const value of ["pässword", "a’b", "two\nlines"])
      expect(problem(() => saveSecret("Mail", "LOGIN", ["Mail"], value))).toBe("characters");
    native.ios = undefined;
    expect(problem(() => saveSecret("Mail", "LOGIN", ["Mail"], "pässword"))).toBeNull();
  });
});
