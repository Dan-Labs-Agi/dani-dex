import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { unzipSync } from "fflate";
import { buildProductionCatalog } from "./build/build-production-catalog";

const newSkills = [
  "amazon-listing-build",
  "amazon-search-optimization",
  "amazon-sponsored-products-audit",
  "ecommerce-cart-recovery-flow",
  "ecommerce-paid-acquisition",
  "ecommerce-post-purchase-flow",
  "ecommerce-returns-operations",
  "ecommerce-review-operations",
  "ecommerce-roas-reconciliation",
  "ecommerce-unit-economics",
  "ecommerce-welcome-flow",
  "fba-inventory-health",
  "inventory-reorder-plan",
  "marketplace-compliance-review",
  "merchant-feed-audit",
  "product-photography-brief",
  "shopify-product-listing",
  "shopify-product-seo",
  "sku-demand-forecast",
];

const reportDirectory = resolve(import.meta.dirname, "../.openbot-build/marketplace-ecommerce");
await mkdir(reportDirectory, { recursive: true });
const staging = await mkdtemp(join(reportDirectory, "catalog-"));

try {
  const output = await buildProductionCatalog(join(staging, "output"));
  const catalog = await Bun.file(join(output, "catalog.json")).json();
  const agents = await Bun.file(join(output, "agents.json")).json();
  const version = Number(/^v([1-9]\d*)$/u.exec(catalog.catalogVersion)?.[1]);
  assert.ok(version >= 33, "The ecommerce batch requires catalog v33 or later.");
  assert.equal(agents.catalogVersion, catalog.catalogVersion);

  for (const slug of newSkills) {
    const entries = catalog.skills.filter((skill: { slug: string }) => skill.slug === slug);
    assert.equal(entries.length, 1, slug);
    const [skill] = entries;
    assert.equal(skill.version, version, slug);
    assert.equal(skill.source.provider, "openbot", slug);
    const bundle = unzipSync(await readFile(join(output, skill.bundle)));
    const source = await readFile(resolve(import.meta.dirname, "../", skill.source.url));
    assert.deepEqual(Buffer.from(bundle["SKILL.md"] ?? []), source, slug);
  }

  const report = JSON.stringify({ catalogVersion: catalog.catalogVersion, skillsVerified: newSkills.length });
  await writeFile(join(reportDirectory, "report.json"), `${report}\n`);
  process.stdout.write(`${report}\n`);
} finally {
  await rm(staging, { recursive: true, force: true });
}
