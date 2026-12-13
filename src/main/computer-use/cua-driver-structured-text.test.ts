import { describe, expect, it } from "vitest";
import { parseAnswerLine, rewriteCallAnswer } from "./cua-driver-structured-text";

describe("Computer Use app discovery", () => {
  it("puts launchable apps ahead of Linux processes without changing the full app list", () => {
    const apps = [
      ...Array.from({ length: 250 }, (_, index) => ({ name: `process-${index}`, pid: index + 1 })),
      { name: "Mousepad", kind: "desktop", launch_path: "mousepad", pid: 0 },
    ];
    const content = [{ type: "text", text: apps.map((app) => app.name).join("\n") }];
    const answer = { ok: true, result: { content, structuredContent: { apps } } };

    expect(parseAnswerLine(rewriteCallAnswer(answer, "list_apps") ?? "")).toMatchObject({
      result: {
        content: [
          {
            type: "text",
            text: 'Launchable desktop apps (pass the listed launch_path to launch_app):\n- "Mousepad": "mousepad"',
          },
          ...content,
          { type: "text" },
        ],
        structuredContent: { apps },
      },
    });
    expect(rewriteCallAnswer(answer, "list_windows")).toBe(rewriteCallAnswer(answer));
  });
});
