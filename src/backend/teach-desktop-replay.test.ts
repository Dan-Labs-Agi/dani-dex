import { describe, expect, it } from "vitest";
import { cuaCallResult } from "./teach-desktop-replay";

describe("cuaCallResult", () => {
  it("joins the text parts and keeps the refusal fields", () => {
    const result = cuaCallResult({
      content: [
        { text: "element_token s00000001:0 is out of range", type: "text" },
        { text: "Next: read again", type: "text" },
      ],
      isError: true,
      structuredContent: { status: "refused", refusal: { code: "invalid_element_token" }, hint: "Read again." },
    });
    expect(result.isError).toBe(true);
    expect(result.text).toContain("Next: read again");
    expect(result.structured?.refusal?.code).toBe("invalid_element_token");
  });
  it("treats an unverifiable click as a success", () => {
    const result = cuaCallResult({
      content: [{ text: "Clicked element [5] (pid 123821).", type: "text" }],
      structuredContent: { effect: "unverifiable" },
    });
    expect(result.isError).toBe(false);
  });
  it("copes with an empty answer", () => {
    expect(cuaCallResult(null)).toEqual({ text: "", isError: false, structured: undefined });
  });
  it("keeps a refusal when other driver fields are malformed", () => {
    const result = cuaCallResult({ content: [null], structuredContent: { status: "refused", hint: 7 } });
    expect(result.text).toBe("");
    expect(result.structured?.status).toBe("refused");
    expect(result.structured?.hint).toBeUndefined();
  });
});
