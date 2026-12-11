import { describe, expect, test } from "bun:test";
import { describeChange, markRetries, screenTextOf, snapshotFrom, verifyStep } from "./teach-step-verify";

const element = (id: string, role: string, label: string, extra: Record<string, unknown> = {}) => ({
  element_token: id,
  role,
  label,
  ...extra,
});

const answer = (elements: unknown[], extra: Record<string, unknown> = {}) => ({
  ok: true,
  result: {
    structuredContent: {
      app_name: "Firefox",
      window_title: "Inbox",
      window_bounds: [0, 0, 1280, 800],
      elements,
      ...extra,
    },
  },
});

describe("snapshotFrom", () => {
  test("keeps the element list raw, with both boxes and the flags", () => {
    const snapshot = snapshotFrom(
      answer([element("e1", "push button", "Send", { frame: [10, 20, 60, 40], screenshot_frame: [5, 10, 30, 20], frame_scale: 0.5, enabled: true, visible: true })]),
      7,
    );
    expect(snapshot).not.toBeNull();
    expect(snapshot?.elements[0]).toEqual({
      id: "e1",
      role: "push button",
      label: "Send",
      frame: [10, 20, 60, 40],
      screenshotFrame: [5, 10, 30, 20],
      frameScale: 0.5,
      enabled: true,
      visible: true,
    });
    expect(snapshot?.app).toBe("Firefox");
    expect(snapshot?.window).toBe("Inbox");
    expect(snapshot?.width).toBe(1280);
    expect(snapshot?.height).toBe(800);
    expect(snapshot?.screenText).toEqual(["Send"]);
  });

  test("a picture with no tree is not a snapshot: nothing was read, so nothing is claimed", () => {
    expect(snapshotFrom({ ok: true, result: { content: [{ type: "image", data: "AAA" }] } }, 1)).toBeNull();
    expect(snapshotFrom(null, 1)).toBeNull();
  });
});

describe("screenTextOf", () => {
  test("drops blanks and repeats, and keeps reading order", () => {
    const text = screenTextOf([
      { id: "a", role: "label", label: "Inbox" },
      { id: "b", role: "label", label: "  " },
      { id: "c", role: "label", label: "Inbox" },
      { id: "d", role: "button", label: "Send" },
    ]);
    expect(text).toEqual(["Inbox", "Send"]);
  });
});

describe("verifyStep", () => {
  const before = snapshotFrom(answer([element("e1", "button", "Send")]), 0);

  test("a step nothing was read after is not verified", () => {
    const result = verifyStep({ action: "click", before, after: null, now: 5 });
    expect(result.verified).toBe(false);
    expect(result.method).toBe("none");
    expect(result.at).toBe(5);
  });

  test("an unchanged window does not read as success", () => {
    const after = snapshotFrom(answer([element("e1", "button", "Send")]), 10);
    const result = verifyStep({ action: "click", before, after, now: 10 });
    expect(result.verified).toBe(false);
    expect(result.observed).toContain("Nothing changed");
  });

  test("a click that changed the tree is verified, and the change is named", () => {
    const after = snapshotFrom(answer([element("e1", "button", "Send"), element("e2", "label", "Sent")], { window_title: "Inbox (1)" }), 10);
    const result = verifyStep({ action: "click", before, after, now: 10 });
    expect(result.verified).toBe(true);
    expect(result.method).toBe("accessibility_diff");
    expect(result.observed).toContain("appeared");
  });

  test("typed text read back from the field is the strongest evidence there is", () => {
    const typed = snapshotFrom(answer([element("e1", "textbox", "alex42")]), 10);
    const result = verifyStep({ action: "type", target: { label: "User name" }, value: "alex42", before, after: typed, now: 10 });
    expect(result.verified).toBe(true);
    expect(result.method).toBe("value_read");
  });

  test("an empty read after the step is unverified, not a success", () => {
    const empty = snapshotFrom(answer([]), 10);
    const result = verifyStep({ action: "click", before, after: empty, now: 10 });
    expect(result.verified).toBe(false);
  });

  test("a note has no effect of its own", () => {
    const result = verifyStep({ action: "note", before, after: before, now: 1 });
    expect(result.verified).toBe(false);
    expect(result.method).toBe("none");
  });
});

describe("describeChange and markRetries", () => {
  test("names a title change and counts what came and went", () => {
    const a = snapshotFrom(answer([element("e1", "button", "Send")], { window_title: "Inbox" }), 0);
    const b = snapshotFrom(answer([element("e2", "button", "OK")], { window_title: "Sent" }), 1);
    const text = describeChange(a, b);
    expect(text).toContain('from "Inbox" to "Sent"');
    expect(text).toContain("1 element appeared");
    expect(text).toContain("1 element disappeared");
  });

  test("a repeat of a step that never verified marks both", () => {
    const steps = markRetries([
      { action: "click", target: { label: "Send" }, outcome: "failed" },
      { action: "click", target: { label: "Send" }, outcome: "success" },
    ]);
    expect(steps[0]?.outcome).toBe("retried");
    expect(steps[1]?.retryOf).toBe(0);
  });
});
