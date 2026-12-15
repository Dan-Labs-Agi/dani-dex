import { describe, expect, it } from "vitest";
import { fetchInstallerResponse, isRetryableDownloadStatus } from "./hermes-installer";

const ok = () => new Response("body", { status: 200 });
const status = (code: number) => new Response("nope", { status: code });

function countingFetch(responses: Response[]) {
  const seen: string[] = [];
  const fetchImpl = async (input: string | URL | Request) => {
    seen.push(String(input));
    return responses.shift() ?? status(500);
  };
  return { fetchImpl, seen };
}

describe("the installer download when the host is busy", () => {
  it("tries again after a 429 and takes the success", async () => {
    const { fetchImpl, seen } = countingFetch([status(429), ok()]);
    const response = await fetchInstallerResponse(fetchImpl, "https://example.test/i.sh", {
      signal: new AbortController().signal,
      timeoutMs: 5_000,
      delaysMs: [0, 0],
    });
    expect(response.status).toBe(200);
    expect(seen).toHaveLength(2);
  });

  it("gives up after the last try and hands back the 429 so the wording can say why", async () => {
    const { fetchImpl, seen } = countingFetch([status(429), status(429), status(429)]);
    const response = await fetchInstallerResponse(fetchImpl, "https://example.test/i.sh", {
      signal: new AbortController().signal,
      timeoutMs: 5_000,
      delaysMs: [0, 0],
    });
    expect(response.status).toBe(429);
    expect(isRetryableDownloadStatus(response.status)).toBe(true);
    expect(seen).toHaveLength(3);
  });

  it("does not retry a missing file", async () => {
    const { fetchImpl, seen } = countingFetch([status(404)]);
    const response = await fetchInstallerResponse(fetchImpl, "https://example.test/i.sh", {
      signal: new AbortController().signal,
      timeoutMs: 5_000,
      delaysMs: [0, 0],
    });
    expect(response.status).toBe(404);
    expect(seen).toHaveLength(1);
  });
});
