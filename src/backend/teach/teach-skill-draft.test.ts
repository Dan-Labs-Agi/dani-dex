import type { TeachTrace } from "@dani-dex/contracts/ipc";
import { describe, expect, it } from "vitest";
import { readSkillFrontmatter } from "../skills/skill-frontmatter";
import { teachSkillDraft } from "./teach-skill-draft";

const trace: TeachTrace = {
  id: "00000000-0000-0000-0000-000000000000",
  name: "Check in a guest",
  app: "Any PMS",
  status: "ready",
  startedAt: 0,
  steps: [
    { index: 0, at: 0, action: "click", target: { role: "button", label: "Check in" } },
    { index: 1, at: 1, action: "type", target: { role: "textbox", label: "Guest name" }, value: "Ada" },
    {
      index: 2,
      at: 2,
      action: "type",
      target: { role: "textbox", label: "Password" },
      value: "{{secret}}",
      masked: true,
    },
    { index: 3, at: 3, action: "key", value: "Enter" },
  ],
};

describe("teachSkillDraft", () => {
  it("writes a skill the app accepts", () => {
    const { slug, markdown } = teachSkillDraft(trace);
    expect(slug).toBe("check-in-a-guest");
    expect(readSkillFrontmatter(markdown, slug).problem).toBeUndefined();
  });

  it("has a check per step, parameters for hidden values, and stops on mismatch", () => {
    const { markdown } = teachSkillDraft(trace);
    expect(markdown.match(/Check: read the window again/gu)).toHaveLength(4);
    expect(markdown).toContain('Type {password} into the textbox "Password"');
    expect(markdown).toContain("a secret. Ask the user for it");
    expect(markdown).toContain("stop and tell the user which step failed");
    expect(markdown).not.toContain("{{secret}}");
  });

  it("includes observed screens as reference data in the draft", () => {
    const { markdown } = teachSkillDraft({
      ...trace,
      startedAt: 100,
      screens: [{ at: 250, app: "Office", title: "Guests", rows: [{ role: "button", name: "Confirm" }] }],
    });
    expect(markdown).toContain("## Observed screens");
    expect(markdown).toContain('{"atMs":150,"app":"Office","title":"Guests"');
    expect(markdown).toContain('{"role":"button","name":"Confirm"}');
  });
});
