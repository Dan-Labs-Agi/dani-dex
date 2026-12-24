import { execFileSync } from "node:child_process";
import { copyFileSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { createDaniDexLogger } from "@dani-dex/logging";

interface CratePackage {
  name: string;
  version: string;
  license: string | null;
  repository: string | null;
  source: string | null;
  manifest_path: string;
}

const logger = createDaniDexLogger("write-operator-broker-licenses");
const root = resolve(import.meta.dirname, "../..");
const sourceRoot = join(root, "native/dani-mcp");
const noticesPath = join(root, "build/licenses/operator-broker-LICENSES");
const rustNoticesPath = join(root, "build/licenses/operator-broker-Rust-library-LICENSES.html");
const apacheTextPath = join(root, "marketplace/production-catalog/licenses/APACHE-2.0.txt");
const appTargets = [
  "aarch64-apple-darwin",
  "x86_64-apple-darwin",
  "x86_64-pc-windows-msvc",
  "x86_64-unknown-linux-gnu",
  "aarch64-unknown-linux-gnu",
];

export function requireOperatorBrokerLicenses(rustVersion: string | undefined): void {
  const notices = readFileSync(noticesPath, "utf8");
  const missing = [...lockedCrates(), `Rust standard library ${rustVersion}`].filter(
    (name) => !notices.includes(`\n${name} |`),
  );
  if (missing.length > 0) {
    throw new Error(
      `${noticesPath} does not name ${missing.join(", ")}. Run "bun run licenses:operator-broker" and commit the files.`,
    );
  }
}

function lockedCrates(): string[] {
  const lock = readFileSync(join(sourceRoot, "Cargo.lock"), "utf8");
  return Array.from(
    lock.matchAll(/name = "([^"]+)"\nversion = "([^"]+)"\nsource = /g),
    ([, name, version]) => `${name} ${version}`,
  );
}

function cargo(command: string, args: string[]): string {
  return execFileSync(command, args, { cwd: sourceRoot, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
}

function licenseFiles(crate: CratePackage): { name: string; text: string }[] {
  const folder = dirname(crate.manifest_path);
  const files = readdirSync(folder, { recursive: true, encoding: "utf8", withFileTypes: true })
    .filter((entry) => entry.isFile() && /^(?:licen[sc]e|copying|copyright|notice|unlicense)/i.test(entry.name))
    .map((entry) => join(entry.parentPath, entry.name))
    .sort();
  if (files.length === 0 && crate.license === "Apache-2.0") {
    return [{ name: "no file in the package, standard text", text: readFileSync(apacheTextPath, "utf8") }];
  }
  if (files.length === 0) throw new Error(`${crate.name} ${crate.version} has no license file (${crate.license}).`);
  return files.map((file) => ({ name: file.slice(folder.length + 1), text: readFileSync(file, "utf8") }));
}

function writeOperatorBrokerLicenses(): void {
  const metadata: { packages: CratePackage[] } = JSON.parse(
    cargo("cargo", [
      "metadata",
      "--locked",
      "--format-version=1",
      ...appTargets.map((target) => `--filter-platform=${target}`),
    ]),
  );
  const crates = metadata.packages
    .filter((crate) => crate.source !== null)
    .sort(
      (left, right) => left.name.localeCompare(right.name, "en") || left.version.localeCompare(right.version, "en"),
    );
  const built = new Set(crates.map((crate) => `${crate.name} ${crate.version}`));
  const texts = new Map<string, string[]>();
  for (const crate of crates) {
    for (const file of licenseFiles(crate)) {
      const text = file.text.replaceAll("\r\n", "\n").trimEnd();
      texts.set(text, [...(texts.get(text) ?? []), `${crate.name} ${crate.version} (${file.name})`]);
    }
  }
  const rustVersion = cargo("rustc", ["--version"]).split(" ")[1];
  const sections = [
    "The Autopilot broker, operator/dani-mcp, is built from native/dani-mcp with the Rust crates in this list.\nThe license texts follow the list. A text that more than one crate uses is here one time.",
    [
      ...crates.map(
        (crate) => `${crate.name} ${crate.version} | ${crate.license} | ${crate.repository ?? "https://crates.io"}`,
      ),
      `Rust standard library ${rustVersion} | MIT OR Apache-2.0 | ${basename(rustNoticesPath)}`,
    ].join("\n"),
    "Cargo.lock also names these crates. No system of the app uses them, so they are not in the broker.",
    lockedCrates()
      .filter((name) => !built.has(name))
      .map((name) => `${name} | not in the broker`)
      .join("\n"),
    ...Array.from(texts, ([text, users]) => `${"=".repeat(80)}\n${users.join("\n")}\n${"-".repeat(80)}\n\n${text}`),
  ];
  writeFileSync(noticesPath, `${sections.join("\n\n")}\n`);
  const sysroot = cargo("rustc", ["--print", "sysroot"]).trim();
  copyFileSync(join(sysroot, "share/doc/rust/COPYRIGHT-library.html"), rustNoticesPath);
  logger.info(`Wrote ${texts.size} license texts of ${crates.length} crates to ${noticesPath}`);
}

if (import.meta.main) writeOperatorBrokerLicenses();
