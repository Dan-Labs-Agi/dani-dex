import { describe, expect, it } from "vitest";
import { analyticsDomain } from "./analytics-domain";

describe("analyticsDomain", () => {
  it("keeps only the registrable part of a public hostname", () => {
    expect(analyticsDomain("  Private-Subdomain.Example.co.uk. ")).toBe("example.co.uk");
  });

  it.each(["", "localhost", "192.168.0.1", "device.home.arpa"])("omits %j", (hostname) => {
    expect(analyticsDomain(hostname)).toBeUndefined();
  });
});
