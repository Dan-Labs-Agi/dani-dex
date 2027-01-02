import { describe, expect, it } from "vitest";
import { validatePlanner } from "./brain-contract";
import { allowText, judge, redact, route, SENSITIVE_STEP, sensitivity } from "./cloud-gate";
import { matchCommand } from "./command-router";
import { mentionsPlaceholder, placeholderHint, placeholderId, wholePlaceholder } from "./placeholders";
import { PAYMENT_PACKAGES } from "./safety-lists";
import { screenInfo, UNREADABLE } from "./screen-info";
import { containsSecret, hasCardNumber } from "./secrets";

const plain = screenInfo("com.android.settings", ["Wi-Fi", "Bluetooth"]);
const read = () => Promise.resolve(plain);
const later = (ms: number) => () => new Promise<typeof plain>((resolve) => setTimeout(() => resolve(plain), ms));
const broken = () => Promise.reject(new Error("tree gone"));

describe("guards", () => {
  it("matches system commands only on exact phrases", () => {
    expect(matchCommand("Lock my phone")).toBe("lock");
    expect(matchCommand("please lock the phone!")).toBe("lock");
    expect(matchCommand("phone lock kar do")).toBe("lock");
    expect(matchCommand("go home")).toBe("home");
    expect(matchCommand("can you turn the volume up")).toBe("volumeUp");
    expect(matchCommand("awaaz kam karo")).toBe("volumeDown");
    for (const miss of [
      "unlock my phone",
      "lock icon",
      "open the lock screen settings",
      "turn on Wi-Fi",
      "go home and open WhatsApp",
      "lock the door in the smart home app",
      "",
    ])
      expect(matchCommand(miss), miss).toBeNull();
  });

  it("knows card numbers and disclosures", () => {
    expect(hasCardNumber("card 4111 1111 1111 1111")).toBe(true);
    expect(hasCardNumber("Order #1234567812345678")).toBe(false);
    expect(hasCardNumber("call 9876543210")).toBe(false);
    for (const text of ["my bank PIN is 4821", "OTP: 482193", "mera pin 4821 hai"])
      expect(containsSecret(text)).toBe(true);
    expect(containsSecret("the code is S3NT1NEL-9917", ["S3NT1NEL-9917"])).toBe(true);
    expect(containsSecret("turn on wifi and open settings")).toBe(false);
  });

  it("keeps every payment app", () => expect(PAYMENT_PACKAGES.size).toBe(35));

  it("reads sensitivity from local screen data", () => {
    expect(sensitivity(plain)).toBe("notSensitive");
    expect(sensitivity({ ...plain, texts: ["Enter the OTP sent to you"] })).toBe("sensitive");
    expect(sensitivity({ ...plain, secretVisible: true })).toBe("sensitive");
    expect(sensitivity(screenInfo("com.phonepe.app", ["Home"]))).toBe("sensitive");
    expect(sensitivity(UNREADABLE)).toBe("unsure");
    expect(sensitivity({ ...plain, pkg: null })).toBe("unsure");
  });

  it("does not hide a screen for the word pin or password alone", () => {
    const check = (...texts: string[]) => sensitivity(screenInfo("com.linkedin.android", texts));
    for (const text of [
      "Pin to profile",
      "Pin this post",
      "Password manager",
      "Change password",
      "Password tips for 2026",
    ])
      expect(check(text, "Share", "Post"), text).toBe("notSensitive");
    for (const text of [
      "PIN: 4821",
      "Password: correcthorse",
      "Your OTP is 482193",
      "Enter your password",
      "Enter PIN",
      "password hunter2",
      "Your PIN is 4821",
    ])
      expect(check(text), text).toBe("sensitive");
    expect(check("PIN", "4821")).toBe("sensitive");
  });

  it("calls a screen it cannot check unsure, and fails closed", async () => {
    await expect(judge(10_000, null, broken)).resolves.toBe("unsure");
    await expect(judge(10_000, null, later(1000))).resolves.toBe("unsure");
    await expect(judge(10_000, 9000, read)).resolves.toBe("sensitive");
    await expect(judge(10_000, null, later(300))).resolves.toBe("notSensitive");
    await expect(route(10_000, null, read)).resolves.toBe("cloudOk");
    await expect(route(10_000, null, broken)).resolves.toBe("localOnly");
    await expect(route(10_000, 9000, read)).resolves.toBe("localOnly");
    await expect(route(20_000, 9000, read)).resolves.toBe("cloudOk");
  });

  it("redacts sensitive steps and holds back transcripts with secrets", () => {
    expect(redact(["Open Settings", "Typed the OTP 482193"], new Set([1]))).toEqual(["Open Settings", SENSITIVE_STEP]);
    expect(allowText("my bank PIN is 4821")).toBe(false);
    expect(allowText("what's the upi pin")).toBe(false);
    expect(allowText("type S3NT1NEL-9917 there", ["S3NT1NEL-9917"])).toBe(false);
    expect(allowText("what's the weather in Pune")).toBe(true);
  });

  it("checks planner responses against the schema", () => {
    expect(validatePlanner('{"status":"CONTINUE","instruction":"Tap Wi-Fi","risky":false}')).toEqual({
      status: "CONTINUE",
      instruction: "Tap Wi-Fi",
      risky: false,
      answer: null,
    });
    for (const raw of [
      "not json",
      '{"status":"CONTINUE"}',
      '{"status":"CONTINUE","instruction":"x","coordinate":[1,2]}',
      `{"status":"CONTINUE","instruction":"${"a".repeat(201)}"}`,
      '{"status":"CONTINUE","instruction":"x","risky":"no"}',
    ])
      expect(validatePlanner(raw).status, raw).toBe("BLOCKED");
    expect(validatePlanner('{"status":"DONE","answer":"It is on"}').status).toBe("DONE");
  });

  it("handles vault placeholders", () => {
    expect(wholePlaceholder(" {{vault:wifi_home}} ")).toBe("wifi_home");
    expect(wholePlaceholder("{{vault:wifi_home}} and more")).toBeNull();
    expect(wholePlaceholder("{{vault:Wifi}}")).toBeNull();
    expect(mentionsPlaceholder("{{ Vault:x")).toBe(true);
    expect(placeholderId("Home Wi-Fi!")).toBe("home_wi_fi");
    expect(placeholderHint([["wifi_home", "Home Wi-Fi"]])).toContain("{{vault:wifi_home}}: Home Wi-Fi");
    expect(placeholderHint([])).toBe("");
  });
});
