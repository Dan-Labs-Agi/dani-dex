import { describe, expect, it } from "vitest";
import { startupRetryWanted } from "./startup-retry";

describe("whether the startup handshake tries again", () => {
  it("tries again when the account service is rate limiting a stranger", () => {
    expect(startupRetryWanted({ blocked: false, status: 429 })).toBe(true);
  });

  it("tries again when the service is failing", () => {
    expect(startupRetryWanted({ blocked: false, status: 503 })).toBe(true);
  });

  it("tries again when the failure carries no status at all", () => {
    expect(startupRetryWanted({ blocked: false, status: null })).toBe(true);
  });

  it("gives up on a refusal the person has to fix", () => {
    expect(startupRetryWanted({ blocked: false, status: 401 })).toBe(false);
    expect(startupRetryWanted({ blocked: false, status: 403 })).toBe(false);
    expect(startupRetryWanted({ blocked: false, status: 404 })).toBe(false);
  });

  it("never retries a blocked network", () => {
    expect(startupRetryWanted({ blocked: true, status: 429 })).toBe(false);
  });
});
