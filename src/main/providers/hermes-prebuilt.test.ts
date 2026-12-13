import { describe, expect, test } from "vitest";
import { rewritePrebuiltReceipt } from "./hermes-installer";

const receipt = {
  schema: 1,
  product: "web",
  platform: "linux",
  arch: "x64",
  node: "26.12.1",
  inputs: {
    sourceHash: "a6ae06",
    prepared: [{ name: "icons", path: "/build/agent/web/public", hash: "2c7b18" }],
  },
  outputHash: "e7d862",
};

describe("prebuilt Hermes products", () => {
  test("a receipt is rewritten for the machine that installs it", () => {
    const rewritten = JSON.parse(
      rewritePrebuiltReceipt(
        JSON.stringify(receipt),
        "/build/agent",
        "/home/som/.hermes/hermes-agent",
        "darwin",
        "arm64",
      ),
    );
    expect(rewritten.platform).toBe("darwin");
    expect(rewritten.arch).toBe("arm64");
    expect(rewritten.inputs.prepared[0].path).toBe("/home/som/.hermes/hermes-agent/web/public");
    expect(rewritten.inputs.sourceHash).toBe("a6ae06");
    expect(rewritten.outputHash).toBe("e7d862");
  });

  test("a prepared path outside the checkout is left alone", () => {
    const elsewhere = {
      ...receipt,
      inputs: { ...receipt.inputs, prepared: [{ name: "icons", path: "/opt/icons", hash: "2c7b18" }] },
    };
    const rewritten = JSON.parse(
      rewritePrebuiltReceipt(
        JSON.stringify(elsewhere),
        "/build/agent",
        "/home/som/.hermes/hermes-agent",
        "linux",
        "x64",
      ),
    );
    expect(rewritten.inputs.prepared[0].path).toBe("/opt/icons");
  });
});
