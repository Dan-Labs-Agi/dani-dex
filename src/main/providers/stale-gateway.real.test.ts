import { spawn } from "node:child_process";
import { mkdir, mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { hermesIsolationPaths } from "../../backend/providers/hermes/hermes-settings";
import { stopGatewayOnStaleRoute } from "./hermes-installer";

const ROUTE = "http://127.0.0.1:4191/v1";

const spawned: number[] = [];

function alive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

/** A process that outlives the caller, the way the gateway daemon does. */
async function fakeGateway(): Promise<number> {
  const child = spawn("/bin/sh", ["-c", "exec sleep 300"], { stdio: "ignore" });
  const pid = child.pid;
  if (pid === undefined) throw new Error("the fake gateway did not start");
  spawned.push(pid);
  await new Promise((resolve) => setTimeout(resolve, 200));
  return pid;
}

interface GatewayRecord {
  readonly pid: number;
  readonly kind: string;
  readonly argv?: readonly string[];
  readonly start_time?: number;
}

async function stateDirectory(record: GatewayRecord | null): Promise<{ directory: string; env: NodeJS.ProcessEnv }> {
  const directory = await mkdtemp(join(tmpdir(), "stale-gateway-"));
  const env: NodeJS.ProcessEnv = { ...process.env, HERMES_HOME: "", DANI_HERMES_ROOT: join(directory, "shared") };
  const paths = hermesIsolationPaths(env, directory);
  if (paths === null) throw new Error("the isolation paths did not resolve");
  await mkdir(paths.HERMES_HOME, { recursive: true });
  if (record !== null) {
    await writeFile(join(paths.HERMES_HOME, "gateway.pid"), JSON.stringify(record), "utf8");
  }
  return { directory, env };
}

/** The record's start time is hundredths of a second since the epoch. */
function startTime(agoMs: number): number {
  return Math.round((Date.now() - agoMs) / 10);
}

afterEach(() => {
  for (const pid of spawned.splice(0)) {
    try {
      process.kill(pid, "SIGKILL");
    } catch {
      // already gone
    }
  }
});

describe("stopGatewayOnStaleRoute", () => {
  it("stops a gateway an earlier launch left running, even when the launcher cannot reach it", async () => {
    const pid = await fakeGateway();
    const { directory, env } = await stateDirectory({
      pid,
      kind: "hermes-gateway",
      argv: ["hermes", "gateway", "run"],
      start_time: startTime(60 * 60 * 1000),
    });

    const stopped = await stopGatewayOnStaleRoute(ROUTE, directory, env);

    expect(stopped).toBe(true);
    expect(alive(pid)).toBe(false);
  }, 60_000);

  it("leaves a gateway this launch started alone", async () => {
    const pid = await fakeGateway();
    const { directory, env } = await stateDirectory({ pid, kind: "hermes-gateway", start_time: startTime(0) });

    const stopped = await stopGatewayOnStaleRoute(ROUTE, directory, env);

    expect(stopped).toBe(false);
    expect(alive(pid)).toBe(true);
  }, 60_000);

  it("does not stop a gateway whose age it cannot read", async () => {
    const pid = await fakeGateway();
    const { directory, env } = await stateDirectory({ pid, kind: "hermes-gateway" });

    const stopped = await stopGatewayOnStaleRoute(ROUTE, directory, env);

    expect(stopped).toBe(false);
    expect(alive(pid)).toBe(true);
  }, 60_000);

  it("does nothing when no gateway record was left", async () => {
    const { directory, env } = await stateDirectory(null);

    await expect(stopGatewayOnStaleRoute(ROUTE, directory, env)).resolves.toBe(false);
  }, 60_000);
});
