import { createAdditionalAgentDraft, FirstAgentSetup } from "@dani-dex/ui/features/agents/FirstAgentSetup";
import { fireEvent, render, screen } from "@solidjs/testing-library";
import { describe, expect, it, vi } from "vitest";

function renderSetup() {
  const draft = createAdditionalAgentDraft(() => 0.5);
  const onSubmit = vi.fn();
  const onChange = vi.fn();
  const view = render(() => (
    <FirstAgentSetup value={draft} suggestions={[]} mode="additional" onChange={onChange} onSubmit={onSubmit} />
  ));
  return { ...view, draft, onSubmit };
}

describe("FirstAgentSetup", () => {
  it("asks for the name in the open and puts the rest behind More options", () => {
    const { container } = renderSetup();
    const name = screen.getByRole("textbox", { name: "Name" });
    const disclosure = container.querySelector<HTMLDetailsElement>("details.first-agent-more-options");
    if (disclosure === null) throw new Error("the More options disclosure is missing");
    expect(disclosure.open).toBe(false);
    expect(disclosure.contains(name)).toBe(false);
    expect(disclosure.querySelector("textarea")).not.toBeNull();
  });

  it("shows the purpose field once More options is opened", () => {
    const { container } = renderSetup();
    const disclosure = container.querySelector<HTMLDetailsElement>("details.first-agent-more-options");
    if (disclosure === null) throw new Error("the More options disclosure is missing");
    const summary = disclosure.querySelector("summary");
    if (summary === null) throw new Error("the disclosure has no summary");
    fireEvent.click(summary);
    expect(disclosure.open).toBe(true);
    expect(screen.getByRole("textbox", { name: "What should this agent help with?" })).toBeTruthy();
  });

  it("creates the agent from the name alone", () => {
    const { onSubmit, draft } = renderSetup();
    fireEvent.click(screen.getByRole("button", { name: "Create agent" }));
    expect(onSubmit).toHaveBeenCalledWith(draft);
  });
});
