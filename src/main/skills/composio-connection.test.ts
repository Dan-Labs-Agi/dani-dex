// @vitest-environment node

import { describe, expect, it } from "vitest";
import { composioPage, readComposioConnection } from "./composio-connection";

const answer = (results: unknown) => ({
  content: [{ type: "text", text: JSON.stringify({ data: { message: "", results }, successful: true }) }],
});

describe("composio connection answers", () => {
  it("opens only https pages of composio.dev", () => {
    expect(composioPage("https://connect.composio.dev/link/ln_1")).toBe("https://connect.composio.dev/link/ln_1");
    for (const url of [
      "http://connect.composio.dev/link",
      "https://composio.dev.evil.test/link",
      "https://evilcomposio.dev/link",
      "https://user:pass@connect.composio.dev/link",
      "javascript:alert(1)",
      "file:///etc/passwd",
      null,
    ])
      expect(composioPage(url)).toBeNull();
  });

  it("reads only the app that was asked for", () => {
    const result = answer({
      gmail: { status: "initiated", redirect_url: "https://connect.composio.dev/link/ln_1" },
      slack: { status: "active" },
    });
    expect(readComposioConnection(result, "gmail")).toEqual({
      active: false,
      failed: false,
      url: "https://connect.composio.dev/link/ln_1",
    });
    expect(readComposioConnection(result, "slack")?.active).toBe(true);
    expect(readComposioConnection(result, "github")).toBeNull();
    expect(readComposioConnection({ content: [{ type: "text", text: "no" }] }, "gmail")).toBeNull();
  });
});
