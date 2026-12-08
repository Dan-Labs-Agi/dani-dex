// @vitest-environment node

import { describe, expect, it } from "vitest";
import { refusedSessionFailure } from "./thread-items";

const GATEWAY_LOST =
  "Gateway disconnected; turn outcome is unknown. Resume the session to check whether it completed or was interrupted; do not resend the work.";

describe("refusedSessionFailure", () => {
  it("retries a lost Hermes gateway as a dropped connection", () => {
    expect(refusedSessionFailure("dani", GATEWAY_LOST)).not.toBeNull();
    expect(refusedSessionFailure("hermes", GATEWAY_LOST)).not.toBeNull();
  });

  it("does not reclassify other providers' gateway errors", () => {
    expect(refusedSessionFailure("claude", GATEWAY_LOST)).toBeNull();
  });
});
