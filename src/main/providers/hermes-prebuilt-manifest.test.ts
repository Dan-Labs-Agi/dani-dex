import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, test } from "vitest";
import { HERMES_INSTALLER } from "./hermes-installer";

const root = fileURLToPath(new URL("../../../", import.meta.url));

describe("prebuilt Hermes products in a packaged app", () => {
  test("the builder copies the prebuilt products into the app's resources", () => {
    const builder = readFileSync(`${root}electron-builder.yml`, "utf8");
    expect(builder).toContain("from: resources/hermes-prebuilt");
    expect(builder).toContain("to: hermes-prebuilt");
  });

  test("the shipped manifest is for the pinned installer commit", () => {
    const manifest: unknown = JSON.parse(readFileSync(`${root}resources/hermes-prebuilt/manifest.json`, "utf8"));
    if (typeof manifest !== "object" || manifest === null) throw new Error("Invalid prebuilt manifest.");
    const products = (manifest as { products?: { product?: string }[] }).products ?? [];
    expect((manifest as { commit?: string }).commit).toBe(HERMES_INSTALLER.commit);
    expect(products.map((product) => product.product)).toEqual(["web", "tui"]);
  });
});
