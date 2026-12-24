import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { createDaniDexLogger } from "@dani-dex/logging";

const logger = createDaniDexLogger("verify-operator-broker");

export const OPERATOR_BROKER_FILE = process.platform === "win32" ? "dani-mcp.exe" : "dani-mcp";

const NEWEST_GLIBC_MINOR = 35;

export function verifyOperatorBroker(resourcesPath: string): void {
  const broker = join(resourcesPath, "operator", OPERATOR_BROKER_FILE);
  if (!existsSync(broker)) {
    throw new Error(`The Autopilot broker is missing: ${broker}. Run "bun run build:operator-broker".`);
  }
  const file = readFileSync(broker);
  const target = binaryTarget(file);
  if (target !== `${process.platform}-${process.arch}`) {
    throw new Error(`The Autopilot broker is for ${target}, not for ${process.platform}-${process.arch}: ${broker}`);
  }
  assertPortable(file.toString("latin1"));
  assertRuns(broker);
  logger.info(`Verified the Autopilot broker for ${target}: ${broker}`);
}

function binaryTarget(file: Buffer): string {
  if (file.toString("latin1", 0, 4) === "\x7fELF") {
    const machine = file.readUInt16LE(18);
    return `linux-${machine === 0x3e ? "x64" : machine === 0xb7 ? "arm64" : machine}`;
  }
  if (file.readUInt32LE(0) === 0xfeedfacf) {
    const machine = file.readUInt32LE(4);
    return `darwin-${machine === 0x01000007 ? "x64" : machine === 0x0100000c ? "arm64" : machine}`;
  }
  if (file.toString("latin1", 0, 2) === "MZ") {
    const machine = file.readUInt16LE(file.readUInt32LE(0x3c) + 4);
    return `win32-${machine === 0x8664 ? "x64" : machine === 0xaa64 ? "arm64" : machine}`;
  }
  return "an unknown system";
}

function assertPortable(text: string): void {
  const library = /lib(?:ssl|crypto)\.so[.\d]*|vcruntime140[\w]*\.dll/i.exec(text)?.[0];
  if (library) throw new Error(`The Autopilot broker needs ${library}, which not every computer has.`);
  const newest = Math.max(0, ...Array.from(text.matchAll(/GLIBC_2\.(\d+)/g), ([, minor]) => Number(minor)));
  if (newest > NEWEST_GLIBC_MINOR) {
    throw new Error(`The Autopilot broker needs glibc 2.${newest}. The limit is glibc 2.${NEWEST_GLIBC_MINOR}.`);
  }
}

function assertRuns(broker: string): void {
  const folder = mkdtempSync(join(tmpdir(), "dani-dex-operator-broker-"));
  try {
    const answer = execFileSync(broker, ["brief", "--db", join(folder, "check.db"), "--task", "owner"], {
      cwd: folder,
      encoding: "utf8",
      env: { PATH: process.env.PATH ?? "", HOME: folder, LANG: process.env.LANG ?? "C.UTF-8" },
      timeout: 60_000,
    });
    if (!answer.includes('"task_id": "owner"')) {
      throw new Error(`The Autopilot broker gave a wrong answer: ${answer}`);
    }
  } finally {
    rmSync(folder, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 });
  }
}

if (import.meta.main) {
  const [resourcesPath] = process.argv.slice(2);
  if (!resourcesPath) throw new Error("Give the resources folder of the packaged app.");
  verifyOperatorBroker(resolve(resourcesPath));
}
