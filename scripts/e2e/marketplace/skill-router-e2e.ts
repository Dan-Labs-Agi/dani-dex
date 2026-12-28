import assert from "node:assert/strict";
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { AGENT_PROVIDERS, skillConversationEvent } from "@dani-dex/contracts/ipc";
import { Effect } from "effect";
import { strFromU8, unzipSync } from "fflate";
import { parse as parseYaml } from "yaml";
import type { AgentBrowserHost } from "../../../src/backend/agent/turns/turn-lifecycle";
import { getString, isRecord } from "../../../src/backend/protocol";
import { buildProductionCatalog } from "../../build/build-production-catalog";

const OUT = resolve(import.meta.dirname, "../../../.dani-build/skill-router-e2e");
const root = await mkdtemp(join(tmpdir(), "dani-dex-skill-router-"));
const userData = join(root, "user-data");
const home = join(root, "home");
const logPath = join(root, "hermes.jsonl");
const controlPath = join(root, "control.json");
const fakeHermes = join(root, "hermes");

process.env.HOME = home;
process.env.HERMES_HOME = join(home, ".hermes");
process.env.DANI_DEX_HERMES_PATH = fakeHermes;
mkdirSync(home, { recursive: true });

const { installFakeAgent } = await import("../../provider-fakes/host");
const { AgentService } = await import("../../../src/backend/agent/agent-service");
const { AgentStore } = await import("../../../src/backend/stores/agent-store");
const { runCauseEffect } = await import("../../../src/backend/effect-boundary");
const { MailboxStore } = await import("../../../src/backend/stores/mailbox-store");
const { DaniDexDatabase } = await import("../../../src/backend/dani-dex-database");
const { SkillRouter } = await import("../../../src/backend/agent/skills/skill-router-service");

interface TurnStart {
  threadId: string;
  /** The message alone. */
  text: string;
  /** The message with the standing instructions in front of it. */
  raw: string;
}

const report: {
  bundledLegalSkills?: string[];
  catalogVersion?: string;
  routes?: { prompt: string; routed: string | null }[];
  passed: boolean;
  error?: string;
} = { passed: false };

const unused = () => Effect.die(new Error("Not used by this check."));
const browser: AgentBrowserHost = {
  listTabs: () => [],
  toolCanUseTab: () => false,
  beginTakeover: unused,
  endTakeover: () => {},
  resolveUploadTarget: unused,
  handleDynamicTool: unused,
  userControlTabFor: () => null,
  awaitUserControlRelease: unused,
  onChanged: () => () => {},
  onControlChanged: () => () => {},
  onDocumentChanged: () => () => {},
  clearControls: () => {},
  endControl: () => {},
  close: () => Effect.void,
  clearAgentSession: () => Effect.void,
  shareTab: () => undefined,
  unshareThread: () => undefined,
  agentTab: () => null,
};

function turnStarts(): TurnStart[] {
  let lines: string[];
  try {
    lines = readFileSync(logPath, "utf8").split("\n").filter(Boolean);
  } catch {
    return [];
  }
  return lines.flatMap((line) => {
    const entry = JSON.parse(line);
    if (!isRecord(entry) || getString(entry, "event") !== "prompt") return [];
    const threadId = getString(entry, "sessionId");
    const text = getString(entry, "text") ?? "";
    return threadId ? [{ threadId, text, raw: getString(entry, "raw") ?? text }] : [];
  });
}

async function waitFor<T>(label: string, read: () => T | null | undefined | false, timeoutMs = 20_000): Promise<T> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const value = read();
    if (value) return value;
    if (Date.now() > deadline) throw new Error(`Timed out waiting for ${label}.`);
    await new Promise((done) => setTimeout(done, 25));
  }
}

const CATALOG = resolve(import.meta.dirname, "../../../marketplace/production-catalog");
const legalSlugs = [
  "contract-risk-review",
  "contract-redline-draft",
  "nda-triage",
  "msa-review",
  "sow-acceptance-review",
  "privacy-notice-draft",
  "gdpr-readiness",
  "california-privacy-rights",
  "data-rights-request",
  "soc-2-readiness",
  "terms-of-service-draft",
  "ip-ownership-audit",
  "trademark-clearance",
  "trademark-filing-prep",
  "entity-records-check",
  "cap-table-reconciliation",
  "vendor-risk-review",
  "dpa-review",
];

async function verifyLegalBundles() {
  const output = await buildProductionCatalog(join(root, "production-catalog"));
  const manifest = JSON.parse(readFileSync(join(output, "catalog.json"), "utf8"));
  assert.ok(isRecord(manifest));
  const catalogVersion = getString(manifest, "catalogVersion");
  const version = Number(/^v(\d+)$/u.exec(catalogVersion ?? "")?.[1]);
  assert.ok(catalogVersion && version >= 31, `Unexpected catalog version: ${catalogVersion}`);
  assert.ok(Array.isArray(manifest.skills));
  const entries = manifest.skills.filter(isRecord);

  for (const slug of legalSlugs) {
    const entry = entries.find((skill) => skill.slug === slug);
    assert.ok(entry, `Missing ${slug} from the production catalog.`);
    assert.equal(entry.version, version);
    const bundle = `skills/${slug}.zip`;
    assert.equal(entry.bundle, bundle);
    const markdown = unzipSync(readFileSync(join(output, bundle)))["SKILL.md"];
    assert.ok(markdown, `Missing SKILL.md in ${bundle}.`);
    assert.equal(strFromU8(markdown), readFileSync(join(CATALOG, "skills", slug, "SKILL.md"), "utf8"));
  }
  report.catalogVersion = catalogVersion;
  report.bundledLegalSkills = legalSlugs;
}

function skillFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return entry.name === "references" || entry.name === "scripts" ? [] : skillFiles(path);
    return entry.name === "SKILL.md" ? [path] : [];
  });
}
// The skills are the real ones from the team's launch catalog in this repository.
const catalog = skillFiles(CATALOG).flatMap((file) => {
  const frontmatter = /^\uFEFF?---\r?\n([\s\S]*?)\r?\n---/u.exec(readFileSync(file, "utf8"))?.[1];
  const parsed = frontmatter ? parseYaml(frontmatter) : null;
  const meta = isRecord(parsed) ? parsed : null;
  if (!meta || typeof meta.description !== "string") return [];
  const slug = file.split("/").at(-2) ?? "";
  return [
    {
      id: `catalog:${slug}`,
      slug,
      name: typeof meta.name === "string" ? meta.name : slug,
      description: meta.description.trim(),
      source: "catalog",
    },
  ];
});

await installFakeAgent(fakeHermes, "hermes", { FAKE_LOG: logPath, FAKE_CONTROL: controlPath });
const database = new DaniDexDatabase(userData);
const store = new AgentStore(userData, home, database);
const mailbox = new MailboxStore(userData, store.sharedRoot, store.database);
const agents = new AgentService({
  store,
  mailbox,
  browser,
  preferredProvider: "dani",
  offProviders: AGENT_PROVIDERS.filter((provider) => provider !== "dani"),
  busyMessageMode: () => "queue",
  skillRouter: new SkillRouter(() => Effect.succeed(catalog)),
});

const settled = (deliveryId: string) => {
  const status = mailbox.getDelivery(deliveryId)?.delivery.status;
  return status === "completed" || status === "failed" || status === "interrupted" ? status : null;
};

async function ask(agentId: string, text: string): Promise<string | null> {
  const receipt = await runCauseEffect(agents.sendMessage({ agentId, text }));
  const deliveryId = receipt.deliveries[0]?.id;
  assert.ok(deliveryId, `no delivery for ${text}`);
  const status = await waitFor("the message to end", () => settled(deliveryId));
  assert.equal(status, "completed", mailbox.getDelivery(deliveryId)?.delivery.error ?? status);
  const start = turnStarts().find((entry) => entry.text.includes(text));
  if (!start) throw new Error(`the fake Hermes never saw: ${text}`);
  const conversation = await runCauseEffect(agents.readConversation(agentId));
  const chip = conversation.messages.find((message) => message.id === `${deliveryId}:skill-route`);
  const skillId = chip ? (skillConversationEvent(chip)?.skillId ?? null) : null;
  if (skillId) {
    assert.ok(start.text.includes("Skill router:"), `the routed skill note is missing from the prompt: ${start.text}`);
    assert.ok(start.text.includes(text), `the routed skill note replaced the question: ${start.text}`);
  } else {
    assert.ok(!start.text.includes("Skill router:"), `a note was added with no routed skill: ${start.text}`);
  }
  return skillId;
}

try {
  await verifyLegalBundles();
  await runCauseEffect(agents.initialize());
  const agent = await runCauseEffect(
    agents.createAgent({
      name: "Router",
      description: "Checks the skill router.",
      avatarSeed: "router",
      avatarHue: null,
      initialMessage: "Hello there.",
    }),
  );
  await waitFor("the first turn", () => turnStarts().length > 0);
  const cases: [string, string | null][] = [
    ["Write a reply to an angry customer support ticket.", "support-reply"],
    ["Find recurring charges in my bank statement.", "recurring-charges"],
    ["Test my REST API for security vulnerabilities.", "conducting-api-security-testing"],
    ["Thanks, that is all for now.", null],
  ];
  const results: { prompt: string; routed: string | null }[] = [];
  for (const [prompt, slug] of cases) {
    const routed = await ask(agent.id, prompt);
    results.push({ prompt, routed });
    assert.equal(routed, slug, `"${prompt}" routed to ${routed}, expected ${slug}`);
  }
  report.routes = results;
  report.passed = true;
} catch (error) {
  report.error = error instanceof Error ? (error.stack ?? error.message) : String(error);
  process.exitCode = 1;
} finally {
  await runCauseEffect(agents.stop()).catch(() => {});
  database.close();
  mkdirSync(OUT, { recursive: true });
  writeFileSync(join(OUT, "report.json"), `${JSON.stringify(report, null, 2)}\n`);
  await rm(root, { recursive: true, force: true });
  process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
}
