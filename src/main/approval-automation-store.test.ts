import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { type AgentMode, agentModeUpdate } from "@dani-dex/contracts/ipc";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { runCauseEffect } from "../backend/effect-boundary";
import {
  APPROVAL_AUTOMATION_FILE,
  ApprovalAutomation,
  OLDER_APPROVAL_AUTOMATION_FILES,
  readApprovalAutomation,
} from "./approval-automation-store";

const AGENTS = ["full", "asks", "plans", "auto", "new"];
const VERSION_3 = `{"version":3,"defaultAutoApprove":true,"autoApproveOverrides":{"full":true,"asks":false,"plans":false,"auto":false,"new":false},"modes":{"plans":"plan","auto":"auto"}}\n`;
const V3_FILE = "dani-dex-approval-automation-v3.json";

let folder = "";
const file = (name: string) => join(folder, name);
const text = (name: string) => readFileSync(file(name), "utf8");

async function open() {
  const path = file(APPROVAL_AUTOMATION_FILE);
  const older = OLDER_APPROVAL_AUTOMATION_FILES.map(file);
  const initial = await runCauseEffect(readApprovalAutomation(path, AGENTS, older));
  const automation = new ApprovalAutomation({ path, initial, knownAgentIds: () => AGENTS });
  return {
    modes: () => Object.fromEntries(AGENTS.map((id) => [id, automation.mode(id)])),
    choose: (agentId: string, mode: AgentMode) => {
      const { autoApprove = false } = agentModeUpdate(agentId, mode);
      return runCauseEffect(automation.set({ agentId, autoApprove, mode }));
    },
    grant: (agentId: string, autoApprove: boolean) => runCauseEffect(automation.set({ agentId, autoApprove })),
    autoApproves: (agentId: string) => automation.autoApproves(agentId),
  };
}

describe("the saved modes of the agents", () => {
  beforeEach(() => {
    folder = mkdtempSync(join(tmpdir(), "approval-automation-"));
  });
  afterEach(() => rmSync(folder, { recursive: true, force: true }));

  it("moves a version 3 file to version 4 and leaves the version 3 file until a choice is made", async () => {
    writeFileSync(file(V3_FILE), VERSION_3);
    const before = { full: "bypass", asks: "ask", plans: "plan", auto: "auto", new: "ask" };
    const automation = await open();
    expect(automation.modes()).toEqual(before);
    expect(readdirSync(folder)).toEqual([V3_FILE]);
    expect(text(V3_FILE)).toBe(VERSION_3);

    await automation.choose("asks", "yolo");
    expect(readdirSync(folder).sort()).toEqual([V3_FILE, APPROVAL_AUTOMATION_FILE]);
    expect(JSON.parse(text(APPROVAL_AUTOMATION_FILE))).toEqual({
      version: 4,
      defaultAutoApprove: true,
      autoApproveOverrides: { full: true, asks: false, plans: false, auto: false, new: false },
      modes: { plans: "plan", auto: "auto", asks: "yolo" },
    });
    expect((await open()).modes()).toEqual({ ...before, asks: "yolo" });
  });

  it("reads YOLO from a version 4 file and gives no reader of the grants Full access", async () => {
    writeFileSync(
      file(APPROVAL_AUTOMATION_FILE),
      JSON.stringify({ version: 4, defaultAutoApprove: true, autoApproveOverrides: {}, modes: { full: "yolo" } }),
    );
    const automation = await open();
    expect(automation.modes()).toEqual({
      full: "yolo",
      asks: "bypass",
      plans: "bypass",
      auto: "bypass",
      new: "bypass",
    });
    expect(automation.autoApproves("full")).toBe(false);

    await automation.choose("full", "bypass");
    expect(automation.autoApproves("full")).toBe(true);
    await automation.choose("full", "yolo");
    expect(automation.autoApproves("full")).toBe(false);
    await automation.choose("full", "ask");
    expect((await open()).modes().full).toBe("ask");
  });

  it("ends YOLO when Settings or another client saves a permission without a mode", async () => {
    const automation = await open();
    await automation.choose("asks", "yolo");
    await automation.grant("asks", false);
    expect((await open()).modes().asks).toBe("ask");
    await automation.choose("asks", "yolo");
    await automation.grant("asks", true);
    expect((await open()).modes().asks).toBe("bypass");
  });

  it("gives an older build each choice, with YOLO as Ask first", async () => {
    const automation = await open();
    await automation.choose("asks", "yolo");
    await automation.choose("auto", "auto");
    await automation.choose("full", "ask");
    expect(JSON.parse(text(V3_FILE))).toEqual({
      version: 3,
      copyOfVersion: 4,
      defaultAutoApprove: true,
      autoApproveOverrides: { asks: false, auto: false, full: false },
      modes: { auto: "auto" },
    });
    expect((await open()).modes()).toMatchObject({ asks: "yolo", auto: "auto", full: "ask", new: "bypass" });
  });

  it("keeps what the person chose in an older build after the next update", async () => {
    const automation = await open();
    await automation.choose("full", "bypass");
    await automation.choose("auto", "yolo");
    writeFileSync(
      file(V3_FILE),
      JSON.stringify({
        version: 3,
        defaultAutoApprove: true,
        autoApproveOverrides: { full: false, auto: false },
        modes: {},
      }),
    );
    const updated = await open();
    expect(updated.modes()).toMatchObject({ full: "ask", auto: "ask" });
    await updated.choose("auto", "yolo");
    expect((await open()).modes()).toMatchObject({ full: "ask", auto: "yolo" });
  });

  it("gives no agent more than Ask when a mode is not known, and leaves the file as it is", async () => {
    const unknown = JSON.stringify({
      version: 4,
      defaultAutoApprove: true,
      autoApproveOverrides: { full: true },
      modes: { auto: "warp" },
    });
    writeFileSync(file(V3_FILE), VERSION_3);
    writeFileSync(file(APPROVAL_AUTOMATION_FILE), unknown);
    expect((await open()).modes()).toEqual({ full: "ask", asks: "ask", plans: "ask", auto: "ask", new: "ask" });
    expect(text(APPROVAL_AUTOMATION_FILE)).toBe(unknown);
  });
});
