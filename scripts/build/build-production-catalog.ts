import { createHash } from "node:crypto";
import { mkdir, mkdtemp, readdir, readFile, rename, rm, stat, writeFile } from "node:fs/promises";
import { homedir, tmpdir } from "node:os";
import { dirname, join, parse, posix, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { INPUT_LIMITS } from "@dani-dex/contracts/input-limits";
import {
  type AvatarHue,
  isAgentTemplateRoutine,
  isAvatarHue,
  isSkillCategory,
  type MarketplaceAgentRoutine,
  type SkillCategory,
} from "@dani-dex/contracts/ipc";
import { isDynamicRecord, isNumber, isString } from "@dani-dex/contracts/runtime-values";
import { createDaniDexLogger, toLogValue } from "@dani-dex/logging";
import { unzipSync, zipSync } from "fflate";
import { parse as parseYaml } from "yaml";
import { BOT_TEMPLATES, botTemplateSnapshot } from "../../src/backend/bot-templates";

const logger = createDaniDexLogger("build-production-catalog");

const scriptRoot = dirname(fileURLToPath(import.meta.url));
const projectRoot = resolve(scriptRoot, "../..");
const sourceRoot = join(projectRoot, "marketplace", "production-catalog");
const defaultOutput = join(projectRoot, "out", "marketplace-production");
const zipTimestamp = new Date("1980-01-01T00:00:00.000Z");
const dependencyPattern =
  /(?:\bMCP\b|\bconnectors?\b|https?:\/\/|\b(?:npm|pnpm|yarn|bun|pipx?|uv|brew|apt(?:-get)?|cargo)\s+(?:add|install)\b)/iu;

interface UpstreamSource {
  repository: string;
  commit: string;
}

type PackProvider = "openai" | "anthropic" | "cursor";
type VendoredProvider =
  | "seedskill"
  | "humanizer"
  | "addyskills"
  | "pocockskills"
  | "interfacefeel"
  | "obsidianskills"
  | "ytskills"
  | "cyberskills"
  | "loopyskills"
  | "agentreach"
  | "browserharness";
type UpstreamProvider = PackProvider | VendoredProvider;

interface VendoredInfo {
  dir: string;
  license: "MIT" | "Apache-2.0";
  licenseFile: string;
  author: string;
  copyright: string;
  urlPath: (upstreamSkill: string) => string;
  notes: string[];
}

const LICENSE_NOTE = "The license and notice are in `LICENSE.txt` and `NOTICE.txt` in this skill's folder.";
const AGENT_REACH_PATHS: Record<string, string> = { "agent-reach": "agent_reach/skill" };
const POCOCK_FOLDERS: Record<string, string> = {
  "grill-me": "productivity",
  handoff: "productivity",
  teach: "productivity",
};
const VENDORED: Record<VendoredProvider, VendoredInfo> = {
  seedskill: {
    dir: "seed-skill",
    license: "MIT",
    licenseFile: "MIT.txt",
    author: "Jake Schincariol",
    copyright: "2026 Jake Schincariol",
    urlPath: (skill) => skill,
    notes: [
      `\`\${CLAUDE_SKILL_DIR}\` in the commands above is the folder this skill is installed in.`,
      "The scripts use only the Python 3 standard library. Run them with `python3`; installed files are not executable.",
      "The skill reads and writes files in a `seed/` folder in the working folder. Nothing leaves the computer except the public web requests the skill names (App Store reviews, SEC filings), and nothing is sent to the skill's author.",
      LICENSE_NOTE,
    ],
  },
  humanizer: {
    dir: "humanizer",
    license: "MIT",
    licenseFile: "MIT-humanizer.txt",
    author: "Siqi Chen",
    copyright: "2025 Siqi Chen",
    urlPath: () => "",
    notes: [LICENSE_NOTE],
  },
  addyskills: {
    dir: "addy-skills",
    license: "MIT",
    licenseFile: "MIT-addy-skills.txt",
    author: "Addy Osmani",
    copyright: "2025 Addy Osmani",
    urlPath: (skill) => `skills/${skill}`,
    notes: [LICENSE_NOTE],
  },
  pocockskills: {
    dir: "pocock-skills",
    license: "MIT",
    licenseFile: "MIT-pocock-skills.txt",
    author: "Matt Pocock",
    copyright: "2026 Matt Pocock",
    urlPath: (skill) => `skills/${POCOCK_FOLDERS[skill] ?? "engineering"}/${skill}`,
    notes: [LICENSE_NOTE],
  },
  interfacefeel: {
    dir: "interface-feel",
    license: "MIT",
    licenseFile: "MIT-interface-feel.txt",
    author: "Jakub Krehel",
    copyright: "2026 Jakub Krehel",
    urlPath: (skill) => `skills/${skill}`,
    notes: [LICENSE_NOTE],
  },
  obsidianskills: {
    dir: "obsidian-skills",
    license: "MIT",
    licenseFile: "MIT-obsidian-skills.txt",
    author: "Steph Ango",
    copyright: "2026 Steph Ango (@kepano)",
    urlPath: (skill) => `plugins/obsidian/skills/${skill}`,
    notes: [LICENSE_NOTE],
  },
  ytskills: {
    dir: "youtube-skills",
    license: "MIT",
    licenseFile: "MIT-youtube-skills.txt",
    author: "TranscriptAPI",
    copyright: "2026 TranscriptAPI",
    urlPath: (skill) => `skills/${skill}`,
    notes: [
      "This skill calls the TranscriptAPI.com service. It needs a free TranscriptAPI key (a free account, no card). The video ID or link you ask about is sent to transcriptapi.com. Nothing else leaves the computer.",
      LICENSE_NOTE,
    ],
  },
  cyberskills: {
    dir: "cybersecurity-skills",
    license: "Apache-2.0",
    licenseFile: "Apache-2.0-cybersecurity-skills.txt",
    author: "mukul975",
    copyright: "2026 mukul975",
    urlPath: (skill) => `skills/${skill}`,
    notes: ["Use it only on systems and accounts you own or are allowed to test.", LICENSE_NOTE],
  },
  loopyskills: {
    dir: "loopy-skills",
    license: "MIT",
    licenseFile: "MIT-loopy-skills.txt",
    author: "Forward Future",
    copyright: "2026 Forward Future",
    urlPath: (skill) => `skills/${skill}`,
    notes: [LICENSE_NOTE],
  },
  agentreach: {
    dir: "agent-reach-skill",
    license: "MIT",
    licenseFile: "MIT-agent-reach.txt",
    author: "Agent Eyes",
    copyright: "2025 Agent Eyes",
    urlPath: (skill) => AGENT_REACH_PATHS[skill] ?? skill,
    notes: [
      "This is an install-this-tool skill. It needs the free Agent Reach command line tool, installed from its GitHub repository by the steps in this skill. Ask before installing anything.",
      LICENSE_NOTE,
    ],
  },
  browserharness: {
    dir: "browser-harness-skill",
    license: "MIT",
    licenseFile: "MIT-browser-harness.txt",
    author: "Browser Use",
    copyright: "2026 Browser Use",
    urlPath: (skill) => `skills/${skill}`,
    notes: [
      "This is an install-this-tool skill. It needs the free browser-harness tool and a Chrome you allow it to control. It can act in logged-in sessions, so use it only with your approval for each task. Ask before installing anything.",
      LICENSE_NOTE,
    ],
  },
};

function isVendored(source: string): source is VendoredProvider {
  return source in VENDORED;
}

interface PackSpec {
  slug: string;
  source: PackProvider;
  upstreamPath: string;
  aliasPrefixes: string[];
  category: SkillCategory;
  description: string;
}

interface Pack {
  spec: PackSpec;
  folders: string[];
}

type SkillSpec = {
  slug: string;
  category: SkillCategory;
  featured: boolean;
} & (
  | { source: "openbot"; toolGuide?: boolean }
  | { source: UpstreamProvider; upstreamSkill: string; pack?: Pack; description?: string }
);

interface AgentSpec {
  category: SkillCategory;
  featured: boolean;
  slug: string;
  name: string;
  title: string;
  description: string;
  avatarSeed?: string;
  avatarHue: AvatarHue;
  skills: string[];
  routines: MarketplaceAgentRoutine[];
}

interface CatalogSpec {
  schemaVersion: number;
  catalogVersion: string;
  sources: Record<UpstreamProvider, UpstreamSource>;
  skills: SkillSpec[];
  agents: AgentSpec[];
  retiredAgents: string[];
}

interface BuiltSkill {
  id: string;
  versionId: string;
  icon: string;
  iconSha256: string;
  slug: string;
  name: string;
  description: string;
  category: SkillCategory;
  version: number;
  bundle: string;
  bundleSha256: string;
  files: string[];
  featured: boolean;
  license: "Apache-2.0" | "MIT" | "PolyForm-Noncommercial-1.0.0";
  source:
    | { provider: "openbot"; url: string }
    | {
        provider: UpstreamProvider;
        upstreamSkill: string;
        repository: string;
        commit: string;
        url: string;
      };
}

export async function buildProductionCatalog(outputArgument?: string): Promise<string> {
  const spec = await loadCatalogSpec();
  const output = resolve(outputArgument ?? join(defaultOutput, spec.catalogVersion));
  validateOutputTarget(output);
  const version = catalogVersionNumber(spec.catalogVersion);
  const license = await readFile(join(sourceRoot, "licenses", "APACHE-2.0.txt"), "utf8");
  const daniDexLicense = (
    await Promise.all(["LICENSE", "THIRD_PARTY_NOTICES"].map((file) => readFile(join(projectRoot, file), "utf8")))
  ).join("\n");
  const staging = await mkdtemp(join(tmpdir(), "dani-dex-production-catalog-"));

  try {
    const skillOutput = join(staging, "skills");
    await mkdir(skillOutput, { recursive: true });
    const builtSkills: BuiltSkill[] = [];

    for (const skill of spec.skills) {
      const pack = skill.source === "openbot" ? undefined : skill.pack;
      const vendored = skill.source !== "openbot" && isVendored(skill.source);
      const archive =
        skill.source !== "openbot" && pack
          ? await packArchive(pack, spec.sources[skill.source])
          : skill.source !== "openbot" && isVendored(skill.source)
            ? await vendoredArchive(skill, spec.sources[skill.source], VENDORED[skill.source])
            : await promptArchive(skill, skill.source === "openbot" ? daniDexLicense : license, spec.sources);
      const preview = inspectGeneratedArchive(archive, pack !== undefined || vendored, skill.source === "openbot");
      if (preview.slug !== skill.slug) {
        throw new Error(`Skill folder ${skill.slug} does not match its SKILL.md name (${preview.slug}).`);
      }
      const bundle = `skills/${skill.slug}.zip`;
      await writeFile(join(staging, bundle), archive);
      const bundleSha256 = sha256(archive);
      const icon = `skills/${skill.slug}.icon.svg`;
      const artwork = utf8Bytes(createCategoryIcon(skill.category));
      await writeFile(join(staging, icon), artwork);
      builtSkills.push({
        id: skillId(skill.slug),
        versionId: skillVersionId(skill.slug, version, bundleSha256),
        icon,
        iconSha256: sha256(artwork),
        slug: skill.slug,
        name: preview.name,
        description: preview.description,
        category: skill.category,
        version,
        bundle,
        bundleSha256,
        files: preview.files,
        featured: skill.featured,
        license: skillLicense(skill.source),
        source:
          skill.source === "openbot"
            ? {
                provider: "openbot",
                url: `marketplace/production-catalog/skills/${skill.slug}/SKILL.md`,
              }
            : {
                provider: skill.source,
                upstreamSkill: skill.upstreamSkill,
                repository: spec.sources[skill.source].repository,
                commit: spec.sources[skill.source].commit,
                url: upstreamSkillUrl(skill, spec.sources[skill.source]),
              },
      });
    }

    const catalog = {
      schemaVersion: spec.schemaVersion,
      catalogVersion: spec.catalogVersion,
      sources: spec.sources,
      skills: builtSkills,
    };
    const agents = {
      schemaVersion: spec.schemaVersion,
      catalogVersion: spec.catalogVersion,
      agents: spec.agents.map((agent) => buildAgent(agent, builtSkills, version)),
      retired: { agents: spec.retiredAgents },
    };
    const notices = createUpstreamNotices(spec, builtSkills);
    await writeFile(join(staging, "catalog.json"), stableJson(catalog));
    await writeFile(join(staging, "agents.json"), stableJson(agents));
    await writeFile(join(staging, "UPSTREAM_NOTICES.md"), notices);

    const checksumPaths = (await listRelativeFiles(staging)).filter((path) => path !== "SHA256SUMS");
    const checksums = await Promise.all(
      checksumPaths.map(async (path) => `${sha256(await readFile(join(staging, path)))}  ${path}`),
    );
    await writeFile(join(staging, "SHA256SUMS"), `${checksums.join("\n")}\n`);
    await publishStaging(staging, output);
    return output;
  } finally {
    await rm(staging, { recursive: true, force: true });
  }
}

export function validateSkillMarkdown(slug: string, markdown: string): void {
  if (!markdown.startsWith("---\n")) throw new Error(`${slug}/SKILL.md must start with YAML frontmatter.`);
  if (dependencyPattern.test(markdown)) {
    throw new Error(`${slug}/SKILL.md requires a forbidden external dependency or network resource.`);
  }
}

async function promptArchive(skill: SkillSpec, license: string, sources: CatalogSpec["sources"]): Promise<Uint8Array> {
  const root = join(sourceRoot, "skills", skill.slug);
  const markdown = await readFile(join(root, "SKILL.md"), "utf8");
  if (skill.source === "openbot" && skill.toolGuide === true) {
    if (!markdown.startsWith("---\n")) throw new Error(`${skill.slug}/SKILL.md must start with YAML frontmatter.`);
  } else validateSkillMarkdown(skill.slug, markdown);
  const notice =
    skill.source === "openbot"
      ? "Skill instructions for dani-dex. The license and the third-party notices are in LICENSE.txt.\n"
      : createSkillNotice(skill, sources[skill.source]);
  const entries: Record<string, [Uint8Array, { mtime: Date }]> = {
    "LICENSE.txt": [utf8Bytes(license), { mtime: zipTimestamp }],
    "NOTICE.txt": [utf8Bytes(notice), { mtime: zipTimestamp }],
    "SKILL.md": [utf8Bytes(markdown), { mtime: zipTimestamp }],
  };
  if (skill.source === "openbot" && (await pathExists(join(root, "references")))) {
    for (const file of await listRelativeFiles(root, "references")) {
      if (!isPromptReference(file)) throw new Error(`Invalid skill reference in ${skill.slug}: ${file}.`);
      entries[file] = [new Uint8Array(await readFile(join(root, file))), { mtime: zipTimestamp }];
    }
  }
  return zipSync(entries, { level: 9 });
}

function isPromptReference(file: string): boolean {
  return /^references\/[a-z0-9][a-z0-9-]*\.md$/u.test(file);
}

async function vendoredArchive(
  skill: Extract<SkillSpec, { upstreamSkill: string }>,
  upstream: UpstreamSource,
  info: VendoredInfo,
): Promise<Uint8Array> {
  if (!skill.description || skill.description.length > 500) {
    throw new Error(`Vendored skill ${skill.slug} needs a description of at most 500 characters.`);
  }
  const root = join(sourceRoot, "bundles", info.dir, skill.upstreamSkill);
  const license = await readFile(join(sourceRoot, "licenses", info.licenseFile), "utf8");
  const entries: Record<string, [Uint8Array, { mtime: Date }]> = {};
  for (const file of await listRelativeFiles(root)) {
    if (file === "SKILL.md") continue;
    entries[file] = [new Uint8Array(await readFile(join(root, file))), { mtime: zipTimestamp }];
  }
  entries["SKILL.md"] = [
    utf8Bytes(vendoredSkillMarkdown(skill, await readFile(join(root, "SKILL.md"), "utf8"), info)),
    { mtime: zipTimestamp },
  ];
  entries["LICENSE.txt"] = [utf8Bytes(license), { mtime: zipTimestamp }];
  entries["NOTICE.txt"] = [utf8Bytes(vendoredNotice(skill, upstream, info)), { mtime: zipTimestamp }];
  return zipSync(entries, { level: 9 });
}

function vendoredSkillMarkdown(
  skill: Extract<SkillSpec, { upstreamSkill: string }>,
  markdown: string,
  info: VendoredInfo,
): string {
  const end = markdown.indexOf("\n---", 3);
  if (!markdown.startsWith("---\n") || end < 0)
    throw new Error(`${skill.slug}/SKILL.md must start with YAML frontmatter.`);
  const metadata = parseYaml(markdown.slice(4, end));
  if (!isDynamicRecord(metadata) || !isString(metadata.description)) {
    throw new Error(`${skill.slug}/SKILL.md has no description.`);
  }
  const fullDescription = metadata.description.replace(/\s+/gu, " ").trim();
  const kept: string[] = [];
  let inDescription = false;
  for (const line of markdown.slice(4, end).split("\n")) {
    if (/^description:/u.test(line)) {
      inDescription = true;
      kept.push(`description: ${JSON.stringify(skill.description)}`);
    } else if (!inDescription || (!/^\s/u.test(line) && line !== "")) {
      inDescription = false;
      kept.push(line);
    }
  }
  const body = markdown
    .slice(end + 4)
    .replace(/^\r?\n/u, "")
    .trimEnd();
  const notes = info.notes;
  return `---\n${kept.join("\n")}\n---\n\n${body}\n\n## When to use\n\n${fullDescription}\n\n## ${skill.upstreamSkill} in dani-dex\n\n${notes.map((note) => `- ${note}`).join("\n")}\n`;
}

function vendoredNotice(
  skill: Extract<SkillSpec, { upstreamSkill: string }>,
  upstream: UpstreamSource,
  info: VendoredInfo,
): string {
  return `dani-dex production catalog\n\nThis skill is ${skill.upstreamSkill} from ${upstream.repository} at commit ${upstream.commit}, by ${info.author}.\n\nThe files are copied unchanged. The changes are in SKILL.md only: the frontmatter description is shortened to fit the marketplace limit (the full text is kept under "When to use"), and a "${skill.upstreamSkill} in dani-dex" section is added.\n\nUpstream source: ${upstreamSkillUrl(skill, upstream)}\nLicense: ${info.license === "MIT" ? "MIT License" : "Apache License 2.0"}, Copyright (c) ${info.copyright} (included as LICENSE.txt)\n`;
}

async function packArchive(pack: Pack, upstream: UpstreamSource): Promise<Uint8Array> {
  const prefix = pack.spec.slug;
  const root = join(sourceRoot, "bundles", prefix);
  const entries: Record<string, [Uint8Array, { mtime: Date }]> = {
    LICENSE: [new Uint8Array(await readFile(join(root, "LICENSE"))), { mtime: zipTimestamp }],
    "NOTICE.md": [
      utf8Bytes(packNotice(await readFile(join(root, "NOTICE.md"), "utf8"), pack, upstream)),
      { mtime: zipTimestamp },
    ],
  };
  const index: string[] = [];
  for (const folder of pack.folders) {
    const { files, description } = await packSkillFiles(pack, folder, upstream);
    for (const [file, bytes] of files) entries[`skills/${prefix}-${folder}/${file}`] = [bytes, { mtime: zipTimestamp }];
    index.push(`- \`$${prefix}-${folder}\`: ${description.replace(/\s+/gu, " ")}`);
  }
  const markdown = `---\nname: ${prefix}\ndescription: ${JSON.stringify(pack.spec.description)}\n---\n\n# ${prefix}\n\nThis skill installs the ${pack.folders.length} ${prefix} skills below, each as a skill of its own. Call one with \`$<name>\`.\n\n${index.join("\n")}\n`;
  entries["SKILL.md"] = [utf8Bytes(markdown), { mtime: zipTimestamp }];
  return zipSync(entries, { level: 9 });
}

async function packSkillFiles(pack: Pack, folder: string, upstream: UpstreamSource) {
  const root = join(sourceRoot, "bundles", pack.spec.slug);
  const sources = new Map<string, string>();
  for (const file of await listRelativeFiles(join(root, "skills", folder)))
    sources.set(file, `skills/${folder}/${file}`);
  if ([...sources.keys()].some((file) => file.startsWith("agents/"))) {
    throw new Error(`Pack skill ${pack.spec.slug}/${folder} must not have its own agents/.`);
  }
  const texts = new Map<string, string>();
  for (const [file, source] of sources) {
    if (file.endsWith(".md")) texts.set(file, await readFile(join(root, source), "utf8"));
  }
  const agents = (await pathExists(join(root, "agents"))) ? await listRelativeFiles(join(root, "agents")) : [];
  const hasAgents = agents.some((agent) =>
    [...texts.values()].some((text) => text.includes(agent.replace(/\.md$/u, ""))),
  );
  for (const agent of hasAgents ? agents : []) {
    sources.set(`agents/${agent}`, `agents/${agent}`);
    texts.set(`agents/${agent}`, await readFile(join(root, "agents", agent), "utf8"));
  }
  if (!texts.get("SKILL.md")?.startsWith("---\n")) {
    throw new Error(`${pack.spec.slug}/${folder}/SKILL.md must start with YAML frontmatter.`);
  }
  const files = new Map<string, Uint8Array>();
  let description = "";
  for (const [file, source] of sources) {
    const text = texts.get(file);
    if (text === undefined) {
      files.set(file, new Uint8Array(await readFile(join(root, source))));
      continue;
    }
    let renamed = renamePackReferences(text, source, file, pack, folder, upstream);
    if (file === "SKILL.md") {
      renamed = packSkillMarkdown(renamed, pack, folder, hasAgents, [...sources.keys()]);
      description = skillDescription(renamed);
    }
    files.set(file, utf8Bytes(renamed));
  }
  return { files, description };
}

function skillDescription(markdown: string): string {
  const metadata = parseYaml(markdown.match(/^---\r?\n([\s\S]*?)\r?\n---/u)?.[1] ?? "");
  if (!isDynamicRecord(metadata) || !isString(metadata.description))
    throw new Error("Pack SKILL.md has no description.");
  return metadata.description.trim();
}

function packSkillMarkdown(markdown: string, pack: Pack, folder: string, hasAgents: boolean, files: string[]): string {
  const prefix = pack.spec.slug;
  const end = markdown.indexOf("\n---", 3);
  const frontmatter = markdown
    .slice(0, end)
    .split("\n")
    .filter((line) => line.trim() !== "disable-model-invocation: true")
    .map((line) => (line.startsWith("name:") ? `name: ${prefix}-${folder}` : line))
    .join("\n");
  const aliases = pack.spec.aliasPrefixes.map(
    (alias) => ` A ${alias.replace(/-$/u, "")} \`<name>\` is \`${prefix}-${alias}<name>\`.`,
  );
  const notes = [
    `This skill is part of ${prefix}. dani-dex installs each ${prefix} skill as its own skill: the skill \`<name>\` is \`${prefix}-<name>\`.${aliases.join("")} Call a skill with \`$${prefix}-<name>\`.`,
    ...(hasAgents
      ? [
          'For `subagent_type: "<agent>"`, when your harness does not know that type, start a general subagent. Give it the body of `agents/<agent>.md` first, then the task.',
        ]
      : []),
    ...(files.some((file) => /(^|\/)scripts\//u.test(file))
      ? ["Run a script with its interpreter, such as `node`, `bun` or `bash`. Installed files are not executable."]
      : []),
    `The license and notice are in \`../${prefix}/LICENSE\` and \`../${prefix}/NOTICE.md\`.`,
  ];
  return `${frontmatter}${markdown.slice(end).trimEnd()}\n\n## ${prefix} in dani-dex\n\n${notes.map((note) => `- ${note}`).join("\n")}\n`;
}

function renamePackReferences(
  text: string,
  source: string,
  file: string,
  pack: Pack,
  folder: string,
  upstream: UpstreamSource,
): string {
  const prefix = pack.spec.slug;
  const names = [...pack.folders].sort((left, right) => right.length - left.length).map(escapeRegExp);
  const aliases = new Map(
    pack.folders.flatMap((candidate) =>
      pack.spec.aliasPrefixes
        .filter((alias) => candidate.startsWith(alias))
        .map((alias) => [candidate.slice(alias.length), candidate] as const),
    ),
  );
  const named = names.join("|");
  const installedFile = posix.join(`${prefix}-${folder}`, file);
  return text
    .replace(/\]\(([^)\s]+)\)/gu, (link, target: string) => {
      if (/^(?:[a-z][a-z0-9+.-]*:|#|\/)/iu.test(target)) return link;
      const [path = "", anchor] = target.split("#", 2);
      const resolved = posix.normalize(posix.join(posix.dirname(source), path));
      const installed = installedPackPath(resolved, pack);
      const next = installed
        ? posix.relative(posix.dirname(installedFile), installed)
        : `${upstream.repository}/blob/${upstream.commit}/${pack.spec.upstreamPath}/${resolved}`;
      return `](${next}${anchor === undefined ? "" : `#${anchor}`})`;
    })
    .replace(
      new RegExp(`(?<![\\w.-])${escapeRegExp(pack.spec.upstreamPath)}/skills/(${named})/`, "gu"),
      `.agents/skills/${prefix}-$1/`,
    )
    .replace(new RegExp(`(?<![\\w/.$-])/(${named})(?![\\w/-]|\\.\\w)`, "gu"), `$${prefix}-$1`)
    .replace(new RegExp(`\`(${named})\``, "gu"), `\`${prefix}-$1\``)
    .replace(new RegExp(`\\*\\*(${named})\\*\\*`, "gu"), `**${prefix}-$1**`)
    .replace(
      new RegExp(`\\*\\*(${[...aliases.keys()].map(escapeRegExp).join("|") || "(?!)"})\\*\\*`, "gu"),
      (_match, alias: string) => `**${prefix}-${aliases.get(alias)}**`,
    );
}

function installedPackPath(path: string, pack: Pack): string | null {
  const [root, folder, ...rest] = path.split("/");
  if (root === "skills" && folder && pack.folders.includes(folder))
    return posix.join(`${pack.spec.slug}-${folder}`, ...rest);
  return null;
}

function packNotice(notice: string, pack: Pack, upstream: UpstreamSource): string {
  const prefix = pack.spec.slug;
  return `${notice.trimEnd()}\n\nDani Dex publishes that plugin at commit \`${upstream.commit}\` as the skill \`${prefix}\`, which installs\neach folder of its \`skills/\` as the skill \`${prefix}-<folder>\`. The changes are: names of other ${prefix}\nskills in links, commands and mentions start with \`${prefix}-\`, \`disable-model-invocation\` is removed, the\n\`${prefix} in dani-dex\` section is added to each \`SKILL.md\`, a skill that names a subagent gets \`agents/\`, links\nto files outside the skills go to the upstream commit, and the index \`SKILL.md\` is added.\n`;
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/gu, "\\$&");
}

function skillLicense(source: SkillSpec["source"]): BuiltSkill["license"] {
  if (source === "openbot") return "PolyForm-Noncommercial-1.0.0";
  if (isVendored(source)) return VENDORED[source].license;
  return source === "cursor" ? "MIT" : "Apache-2.0";
}

function inspectGeneratedArchive(archive: Uint8Array, vendored: boolean, original: boolean) {
  if (archive.byteLength === 0 || archive.byteLength > 10 * 1024 * 1024) {
    throw new Error("Generated skill archive exceeds the marketplace size limit.");
  }
  const entries = unzipSync(archive);
  const files = Object.keys(entries).sort();
  const promptFiles = original ? files.filter((file) => !isPromptReference(file)) : files;
  if (files.length > 200 || (!vendored && promptFiles.join("\n") !== "LICENSE.txt\nNOTICE.txt\nSKILL.md")) {
    throw new Error(
      `Generated skill archive contains ${files.length} unexpected files: ${files.slice(0, 10).join(", ")}.`,
    );
  }
  const skillFile = entries["SKILL.md"];
  if (!skillFile) throw new Error("Generated skill archive is missing SKILL.md.");
  const markdown = new TextDecoder("utf-8", { fatal: true }).decode(skillFile);
  const match = markdown.match(/^---\s*\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/u);
  if (!match) throw new Error("Generated SKILL.md has invalid frontmatter.");
  const metadata = parseYaml(match[1] ?? "");
  if (!isDynamicRecord(metadata)) throw new Error("Generated SKILL.md metadata is invalid.");
  const name = isString(metadata.name) ? metadata.name.trim() : "";
  const description = isString(metadata.description) ? metadata.description.trim() : "";
  if (!name || name.length > 80 || !description || description.length > 500) {
    throw new Error("Generated SKILL.md exceeds marketplace metadata limits.");
  }
  return { name, description, slug: slugify(name), files };
}

function slugify(name: string): string {
  const slug = name
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/gu, "-")
    .replace(/^-|-$/gu, "")
    .slice(0, 64);
  if (!slug) throw new Error("Generated skill name cannot form a valid slug.");
  return slug;
}

function buildAgent(agent: AgentSpec, skills: BuiltSkill[], version: number) {
  const selected = agent.skills.map((slug) => {
    const skill = skills.find((candidate) => candidate.slug === slug);
    if (!skill) throw new Error(`Agent ${agent.slug} references unknown skill ${slug}.`);
    return {
      skillId: skill.id,
      versionId: skill.versionId,
      slug: skill.slug,
      name: skill.name,
      version: skill.version,
    };
  });
  if (agent.avatarSeed) botTemplateSnapshot({ ...agent, avatarSeed: agent.avatarSeed }, selected);
  const snapshot = {
    id: `openbot-curated-agent-${agent.slug}`,
    slug: agent.slug,
    name: agent.name,
    title: agent.title,
    category: agent.category,
    featured: agent.featured,
    description: agent.description,
    avatarSeed: agent.avatarSeed ?? `openbot-curated-agent-${agent.slug}`,
    avatarHue: agent.avatarHue,
    version,
    skills: selected,
    routines: agent.routines,
  };
  const snapshotHash = sha256(JSON.stringify(snapshot));
  return {
    ...snapshot,
    versionId: `openbot-curated-agent-version-${agent.slug}-v${version}-${snapshotHash.slice(0, 16)}`,
  };
}

async function loadCatalogSpec(): Promise<CatalogSpec> {
  const raw = JSON.parse(await readFile(join(sourceRoot, "catalog.json"), "utf8"));
  if (!isDynamicRecord(raw) || raw.schemaVersion !== 1 || !isString(raw.catalogVersion)) {
    throw new Error("Production catalog metadata is invalid.");
  }
  const sources = parseSources(raw.sources);
  if (!Array.isArray(raw.skills) || !Array.isArray(raw.agents) || !Array.isArray(raw.packs)) {
    throw new Error("Production catalog skills, packs and agents must be arrays.");
  }
  const packs = await Promise.all(raw.packs.map(parsePackSpec).map(packSkillSpec));
  const skills = [...raw.skills.map(parseSkillSpec), ...packs];
  const duplicateSkill = skills.find((skill, index) => skills.findIndex((item) => item.slug === skill.slug) !== index);
  if (duplicateSkill) throw new Error(`Duplicate production skill slug: ${duplicateSkill.slug}.`);
  const agents = [
    ...raw.agents.map(parseAgentSpec),
    ...BOT_TEMPLATES.map((template) => ({
      ...template,
      featured: false,
      skills: [...template.skills],
    })),
  ];
  const agentSlugs = new Set(agents.map((agent) => agent.slug));
  if (agentSlugs.size !== agents.length) throw new Error("Production catalog contains a duplicate agent slug.");
  const retiredAgents = parseRetiredAgents(raw.retired);
  const listedRetired = retiredAgents.find((slug) => agentSlugs.has(slug));
  if (listedRetired) throw new Error(`Retired agent ${listedRetired} is also in the agent list.`);
  return {
    schemaVersion: raw.schemaVersion,
    catalogVersion: raw.catalogVersion,
    sources,
    skills,
    agents,
    retiredAgents,
  };
}

function parseRetiredAgents(value: unknown): string[] {
  if (value === undefined) return [];
  if (
    !isDynamicRecord(value) ||
    !Array.isArray(value.agents) ||
    !value.agents.every((slug) => isString(slug) && /^[a-z0-9][a-z0-9-]*$/u.test(slug)) ||
    new Set(value.agents).size !== value.agents.length
  ) {
    throw new Error("Production catalog retired list is invalid.");
  }
  return value.agents;
}

function parsePackSpec(value: unknown): PackSpec {
  if (
    !isDynamicRecord(value) ||
    !isString(value.slug) ||
    !/^[a-z0-9][a-z0-9-]{0,31}$/u.test(value.slug) ||
    (value.source !== "openai" && value.source !== "anthropic" && value.source !== "cursor") ||
    !isString(value.upstreamPath) ||
    !Array.isArray(value.aliasPrefixes) ||
    !value.aliasPrefixes.every(isString) ||
    !isSkillCategory(value.category) ||
    !isString(value.description)
  ) {
    throw new Error("Production catalog contains an invalid pack.");
  }
  return {
    slug: value.slug,
    source: value.source,
    upstreamPath: value.upstreamPath,
    aliasPrefixes: value.aliasPrefixes,
    category: value.category,
    description: value.description,
  };
}

async function packSkillSpec(spec: PackSpec): Promise<SkillSpec> {
  const entries = await readdir(join(sourceRoot, "bundles", spec.slug, "skills"), { withFileTypes: true });
  const folders = entries
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort();
  const invalid = folders.find((folder) => !/^[a-z0-9][a-z0-9-]{0,63}$/u.test(`${spec.slug}-${folder}`));
  if (invalid) throw new Error(`Pack ${spec.slug} has a skill folder that is not a valid slug: ${invalid}.`);
  return {
    slug: spec.slug,
    category: spec.category,
    featured: false,
    source: spec.source,
    upstreamSkill: spec.upstreamPath,
    pack: { spec, folders },
  };
}

function parseSources(value: unknown): CatalogSpec["sources"] {
  if (!isDynamicRecord(value)) throw new Error("Production catalog sources are invalid.");
  return {
    openai: parseSource(value.openai, "openai"),
    anthropic: parseSource(value.anthropic, "anthropic"),
    cursor: parseSource(value.cursor, "cursor"),
    seedskill: parseSource(value.seedskill, "seedskill"),
    humanizer: parseSource(value.humanizer, "humanizer"),
    addyskills: parseSource(value.addyskills, "addyskills"),
    pocockskills: parseSource(value.pocockskills, "pocockskills"),
    interfacefeel: parseSource(value.interfacefeel, "interfacefeel"),
    obsidianskills: parseSource(value.obsidianskills, "obsidianskills"),
    ytskills: parseSource(value.ytskills, "ytskills"),
    cyberskills: parseSource(value.cyberskills, "cyberskills"),
    loopyskills: parseSource(value.loopyskills, "loopyskills"),
    agentreach: parseSource(value.agentreach, "agentreach"),
    browserharness: parseSource(value.browserharness, "browserharness"),
  };
}

function parseSource(value: unknown, name: string): UpstreamSource {
  if (
    !isDynamicRecord(value) ||
    !isString(value.repository) ||
    !isString(value.commit) ||
    !/^[a-f0-9]{40}$/u.test(value.commit)
  ) {
    throw new Error(`Production catalog source ${name} is invalid.`);
  }
  return { repository: value.repository, commit: value.commit };
}

function parseSkillSpec(value: unknown): SkillSpec {
  if (
    !isDynamicRecord(value) ||
    !isString(value.slug) ||
    !isSkillCategory(value.category) ||
    (value.source !== "openai" &&
      value.source !== "anthropic" &&
      value.source !== "openbot" &&
      !(isString(value.source) && isVendored(value.source))) ||
    (value.source !== "openbot" && !isString(value.upstreamSkill)) ||
    (value.description !== undefined && !isString(value.description)) ||
    (isString(value.source) && isVendored(value.source) && !isString(value.description)) ||
    (value.featured !== undefined && typeof value.featured !== "boolean")
  ) {
    throw new Error("Production catalog contains an invalid skill.");
  }
  const base = {
    slug: value.slug,
    category: value.category,
    featured: value.featured === true,
  };
  if (value.source === "openbot")
    return { ...base, source: "openbot", ...(value.toolGuide === true ? { toolGuide: true } : {}) };
  if (!isString(value.upstreamSkill)) throw new Error("Upstream skill is required.");
  return {
    ...base,
    source: value.source,
    upstreamSkill: value.upstreamSkill,
    ...(isString(value.description) ? { description: value.description } : {}),
  };
}

function parseAgentSpec(value: unknown): AgentSpec {
  if (
    !isDynamicRecord(value) ||
    !isString(value.slug) ||
    !isString(value.name) ||
    !isString(value.title) ||
    !isSkillCategory(value.category) ||
    (value.featured !== undefined && typeof value.featured !== "boolean") ||
    !isString(value.description) ||
    !isNumber(value.avatarHue) ||
    !isAvatarHue(value.avatarHue) ||
    !Array.isArray(value.skills) ||
    !value.skills.every(isString)
  ) {
    throw new Error("Production catalog contains an invalid agent.");
  }
  const routines = value.routines ?? [];
  if (
    !Array.isArray(routines) ||
    routines.length > INPUT_LIMITS.agentRoutines ||
    !routines.every(isAgentTemplateRoutine)
  ) {
    throw new Error(`Production catalog agent ${value.slug} has an invalid routine.`);
  }
  return {
    slug: value.slug,
    name: value.name,
    title: value.title,
    category: value.category,
    featured: value.featured === true,
    description: value.description,
    avatarHue: value.avatarHue,
    skills: value.skills,
    routines,
  };
}

function createSkillNotice(skill: Extract<SkillSpec, { upstreamSkill: string }>, upstream: UpstreamSource): string {
  return `dani-dex production catalog\n\nThis skill is an dani-dex-authored derivative of ${skill.upstreamSkill}\nfrom ${upstream.repository} at commit ${upstream.commit}.\n\nThe instructions were modified for brand-neutral use, reduced to prompt-only content,\nand stripped of external service, connector, executable, and package requirements.\n\nUpstream source: ${upstreamSkillUrl(skill, upstream)}\nLicense: Apache License 2.0 (included as LICENSE.txt)\n`;
}

function createUpstreamNotices(spec: CatalogSpec, skills: BuiltSkill[]): string {
  const entries = skills.map((skill) =>
    skill.source.provider === "openbot"
      ? `- **${skill.slug}** — original dani-dex team instructions; PolyForm Noncommercial 1.0.0.`
      : isVendored(skill.source.provider)
        ? `- **${skill.slug}** — copy of [${skill.source.upstreamSkill}](${skill.source.url}) from ${VENDORED[skill.source.provider].dir} commit \`${skill.source.commit}\` by ${VENDORED[skill.source.provider].author}, with a shortened description and a dani-dex section added; ${VENDORED[skill.source.provider].license}.`
        : skill.source.provider === "cursor"
          ? `- **${skill.slug}** — copy of [${skill.source.upstreamSkill}](${skill.source.url}) from cursor commit \`${skill.source.commit}\`, with pstack skill names prefixed; MIT.`
          : `- **${skill.slug}** — derivative of [${skill.source.upstreamSkill}](${skill.source.url}) from ${skill.source.provider} commit \`${skill.source.commit}\`.`,
  );
  return `# Upstream Notices\n\nThis catalog contains original dani-dex team skills under PolyForm Noncommercial 1.0.0, derivatives from the pinned OpenAI and Anthropic repositories under Apache License 2.0, the skills of the pinned Cursor pstack plugin, with their names prefixed, the seed skills of Jake Schincariol's pinned seed-skill repository, Siqi Chen's pinned humanizer skill, and skills copied from other pinned open-source repositories (Addy Osmani's agent-skills, Matt Pocock's skills, Jakub Krehel's make-interfaces-feel-better, Steph Ango's defuddle, TranscriptAPI's transcript, Forward Future's loopy, Agent Reach, Browser Use's browser-harness) under the MIT License, and the Anthropic-Cybersecurity-Skills of mukul975 under the Apache License 2.0. Each bundle includes its applicable license and notice.\n\n${entries.join("\n")}\n\nCatalog version: \`${spec.catalogVersion}\`\n`;
}

function upstreamSkillUrl(skill: Extract<SkillSpec, { upstreamSkill: string }>, upstream: UpstreamSource): string {
  if (skill.source === "cursor" || skill.source === "seedskill") {
    return `${upstream.repository}/tree/${upstream.commit}/${skill.upstreamSkill}`;
  }
  if (isVendored(skill.source)) {
    const path = VENDORED[skill.source].urlPath(skill.upstreamSkill);
    return path
      ? `${upstream.repository}/tree/${upstream.commit}/${path}`
      : `${upstream.repository}/tree/${upstream.commit}`;
  }
  const segment = skill.source === "openai" ? "skills/.curated" : "skills";
  return `${upstream.repository}/tree/${upstream.commit}/${segment}/${skill.upstreamSkill}`;
}

function skillId(slug: string): string {
  return `openbot-curated-skill-${slug}`;
}

function skillVersionId(slug: string, version: number, bundleSha256: string): string {
  return `openbot-curated-version-${slug}-v${version}-${bundleSha256.slice(0, 16)}`;
}

function catalogVersionNumber(value: string): number {
  const match = /^v([1-9]\d*)$/u.exec(value);
  if (!match?.[1]) throw new Error("Production catalog version must use the form v1, v2, and so on.");
  return Number.parseInt(match[1], 10);
}

function sha256(value: Uint8Array | string): string {
  return createHash("sha256").update(value).digest("hex");
}

function utf8Bytes(value: string): Uint8Array {
  return Uint8Array.from(Buffer.from(value, "utf8"));
}

const categoryArtwork: Record<SkillCategory, { background: string; mark: string }> = {
  coding: { background: "#2463a6", mark: '<path d="M9 18 3 12 9 6"/><path d="m15 6 6 6-6 6"/>' },
  design: {
    background: "#be4d86",
    mark: '<circle cx="9" cy="9" r="5.5"/><rect x="10.5" y="10.5" width="9" height="9" rx="1.5"/>',
  },
  "data-analytics": { background: "#268477", mark: '<path d="M5 20V11"/><path d="M12 20V4"/><path d="M19 20v-6"/>' },
  documents: {
    background: "#7255ce",
    mark: '<path d="M7 3h7l4 4v14H7z"/><path d="M14 3v5h4"/><path d="M10 13h6"/><path d="M10 17h6"/>',
  },
  productivity: { background: "#e88124", mark: '<circle cx="12" cy="12" r="8.5"/><path d="m8 12 3 3 5-6"/>' },
  research: { background: "#3b7dd8", mark: '<circle cx="11" cy="11" r="6.5"/><path d="m16 16 4.5 4.5"/>' },
  automation: {
    background: "#c0563f",
    mark: '<path d="M13 3 5 14h5l-1 7 8-11h-5z" stroke-linejoin="round"/>',
  },
  other: { background: "#526178", mark: '<path d="m12 4 2 5.5L19.5 12 14 14.5 12 20l-2-5.5L4.5 12 10 9.5z"/>' },
};

function createCategoryIcon(category: SkillCategory): string {
  const artwork = categoryArtwork[category];
  return `<svg xmlns="http://www.w3.org/2000/svg" width="80" height="80" viewBox="0 0 80 80"><rect width="80" height="80" rx="18" fill="${artwork.background}"/><g transform="translate(16 16) scale(2)" fill="none" stroke="#ffffff" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${artwork.mark}</g></svg>\n`;
}

function stableJson(value: unknown): string {
  return `${JSON.stringify(value, null, 2)}\n`;
}

function validateOutputTarget(output: string): void {
  const filesystemRoot = parse(output).root;
  const forbidden = new Set([filesystemRoot, resolve(homedir()), projectRoot, sourceRoot]);
  if (forbidden.has(output)) throw new Error(`Refusing to use unsafe output directory: ${output}`);
}

async function publishStaging(staging: string, output: string): Promise<void> {
  await mkdir(dirname(output), { recursive: true });
  if (!(await pathExists(output))) {
    await rename(staging, output);
    return;
  }
  const [stagedFiles, outputFiles] = await Promise.all([listRelativeFiles(staging), listRelativeFiles(output)]);
  if (stagedFiles.length !== outputFiles.length || stagedFiles.some((file, index) => file !== outputFiles[index])) {
    throw new Error(`Output directory already exists with different contents: ${output}`);
  }
  for (const file of stagedFiles) {
    const [staged, existing] = await Promise.all([readFile(join(staging, file)), readFile(join(output, file))]);
    if (!staged.equals(existing)) throw new Error(`Output directory already exists with different contents: ${output}`);
  }
}

async function listRelativeFiles(root: string, relative = ""): Promise<string[]> {
  const directory = join(root, relative);
  const entries = await readdir(directory, { withFileTypes: true });
  const files: string[] = [];
  for (const entry of entries) {
    const child = relative ? `${relative}/${entry.name}` : entry.name;
    if (entry.isDirectory()) files.push(...(await listRelativeFiles(root, child)));
    else if (entry.isFile()) files.push(child);
    else throw new Error(`Catalog output contains an unsupported filesystem entry: ${child}`);
  }
  return files.sort();
}

async function pathExists(path: string): Promise<boolean> {
  try {
    await stat(path);
    return true;
  } catch (error) {
    if (isDynamicRecord(error) && error.code === "ENOENT") return false;
    throw error;
  }
}

function parseArguments(args: string[]): string | undefined {
  if (args.includes("--help")) {
    process.stdout.write("Usage: bun run marketplace:build -- [--output <directory>]\n");
    process.exit(0);
  }
  if (args.length === 0) return undefined;
  if (args.length === 2 && args[0] === "--output" && args[1]) return args[1];
  throw new Error("Usage: bun run marketplace:build -- [--output <directory>]");
}

if (import.meta.main) {
  buildProductionCatalog(parseArguments(process.argv.slice(2)))
    .then((output) => process.stdout.write(`Built production marketplace artifacts at ${output}.\n`))
    .catch((error) => {
      logger.error("Production catalog generation failed.", toLogValue(error));
      process.exitCode = 1;
    });
}
