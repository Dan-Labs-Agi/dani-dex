import { mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import productionCatalog from "../../../marketplace/production-catalog/catalog.json";
import { readSkillFrontmatter } from "../skills/skill-frontmatter";
import { installLaunchCatalog, listLaunchCatalog, withSlugName } from "./launch-catalog";

// The real launch catalog of this repository, installed into a temporary skills folder.
const CATALOG = resolve(import.meta.dirname, "../../../marketplace/production-catalog");
const folders: string[] = [];
afterEach(async () => {
  await Promise.all(folders.splice(0).map((folder) => rm(folder, { recursive: true, force: true })));
});
async function temporary(): Promise<string> {
  const folder = await mkdtemp(join(tmpdir(), "launch-catalog-"));
  folders.push(folder);
  return join(folder, "skills");
}

describe("launch catalog", () => {
  it("lists one skill per slug", async () => {
    const skills = await listLaunchCatalog(CATALOG);
    expect(skills.length).toBeGreaterThan(100);
    expect(new Set(skills.map((skill) => skill.slug)).size).toBe(skills.length);
    expect(skills.some((skill) => skill.slug.startsWith("pstack-"))).toBe(true);
  });

  it("a look changes nothing", async () => {
    const folder = await temporary();
    const status = await installLaunchCatalog(CATALOG, folder, false);
    expect(status.installed).toBe(0);
    expect(status.total).toBeGreaterThan(100);
    expect(await readdir(folder).catch(() => [])).toEqual([]);
  });

  it("installs skills the app accepts, and a second run adds nothing", async () => {
    const folder = await temporary();
    const first = await installLaunchCatalog(CATALOG, folder, true);
    expect(first.installed).toBeGreaterThan(100);
    expect(first.installed).toBe(first.total);
    for (const slug of await readdir(folder)) {
      const text = await readFile(join(folder, slug, "SKILL.md"), "utf8");
      expect(readSkillFrontmatter(text, slug).problem, slug).toBeUndefined();
    }
    const second = await installLaunchCatalog(CATALOG, folder, true);
    expect(second.installed).toBe(0);
    expect(second.existing).toBe(first.installed);
  });

  it("installs only the slugs it is asked for", async () => {
    const folder = await temporary();
    const result = await installLaunchCatalog(CATALOG, folder, true, new Set(["credits-triage", "outreach-draft"]));
    expect(result.installed).toBe(2);
    expect((await readdir(folder)).sort()).toEqual(["credits-triage", "outreach-draft"]);
    const again = await installLaunchCatalog(CATALOG, folder, true, new Set(["credits-triage"]));
    expect(again).toMatchObject({ installed: 0, existing: 1 });
    const supportSlug = "support-payment-dispute-file";
    const support = await installLaunchCatalog(CATALOG, folder, true, new Set([supportSlug]));
    expect(support).toMatchObject({ installed: 1, existing: 0, skipped: 0 });
    const supportText = await readFile(join(folder, supportSlug, "SKILL.md"), "utf8");
    expect(readSkillFrontmatter(supportText, supportSlug).description).toContain("formal payment dispute");
  });

  it("lists and installs the registered marketing skills", async () => {
    const slugs = [
      "customer-segment-research",
      "product-positioning",
      "go-to-market-launch",
      "pricing-and-packaging",
      "competitive-intelligence",
      "organic-search-audit",
      "editorial-content-strategy",
      "marketing-copywriting",
      "landing-page-conversion",
      "paid-acquisition-plan",
      "lifecycle-email",
      "activation-and-retention",
      "growth-experiment-review",
      "marketing-funnel-measurement",
      "creative-campaign-direction",
      "creator-content-brief",
      "community-growth-plan",
      "jobs-to-be-done-interviews",
      "market-sizing-model",
      "category-design-brief",
      "messaging-house",
      "brand-voice-system",
      "account-based-marketing",
      "launch-venue-prep",
      "media-pitch-kit",
      "proof-and-case-studies",
      "review-and-analyst-presence",
      "programmatic-search-pages",
      "answer-engine-visibility",
      "content-repurposing",
      "newsletter-program",
      "webinar-event-program",
      "marketing-localization",
      "youtube-video-script",
      "partner-co-marketing",
      "affiliate-program-design",
      "referral-loop-design",
      "onboarding-path-design",
      "upgrade-flow-conversion",
      "churn-and-win-back",
      "campaign-tagging-governance",
      "marketing-performance-scorecard",
      "ad-creative-testing",
      "marketing-budget-allocation",
      "quarterly-marketing-plan",
      "marketing-calendar-operations",
      "ai-creative-production",
    ];
    const entries = new Map(productionCatalog.skills.map((skill) => [skill.slug, skill]));
    for (const slug of slugs) {
      expect(entries.get(slug)).toMatchObject({ source: "openbot", featured: false });
    }

    const folder = await temporary();
    const result = await installLaunchCatalog(CATALOG, folder, true, new Set(slugs));
    expect(result).toMatchObject({ installed: slugs.length, skipped: 0 });
    expect((await readdir(folder)).sort()).toEqual([...slugs].sort());
  });

  it("sets the name to the slug and keeps the rest", () => {
    const text = '---\nname: "Accessibility Audit"\ndescription: "Audit a page."\n---\n\n# Body\n';
    const edited = withSlugName(text, "accessibility-audit");
    expect(edited).toContain("name: accessibility-audit");
    expect(edited).toContain('description: "Audit a page."');
    expect(edited.endsWith("# Body\n")).toBe(true);
  });
});
