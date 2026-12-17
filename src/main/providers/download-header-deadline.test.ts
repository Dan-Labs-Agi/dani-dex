// @vitest-environment node

import { describe, expect, it } from "vitest";
import { fetchWithHeaderDeadline, type HeaderFetch } from "./download-header-deadline";

describe("a runtime download that never answers", () => {
  it("fails with the stalled message instead of waiting for ever", async () => {
    const neverAnswers: HeaderFetch = (_input, init) =>
      new Promise((_resolve, reject) => {
        init?.signal?.addEventListener("abort", () => reject(init.signal?.reason));
      });
    const started = Date.now();
    await expect(fetchWithHeaderDeadline(neverAnswers, "https://example.test/a.zip", {}, 20)).rejects.toThrow(
      "no data arrived",
    );
    expect(Date.now() - started).toBeLessThan(1_000);
  });

  it("leaves a download that answers alone", async () => {
    const response = new Response("body");
    const answers: HeaderFetch = async () => response;
    await expect(fetchWithHeaderDeadline(answers, "https://example.test/a.zip", {}, 20)).resolves.toBe(response);
  });
});
