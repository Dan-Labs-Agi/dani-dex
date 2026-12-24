import { type ChildProcess, spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { mkdir } from "node:fs/promises";
import { createServer } from "node:http";
import { join, resolve } from "node:path";
import { setTimeout as wait } from "node:timers/promises";
import { z } from "zod";

const mailMessage = z.object({ to: z.tuple([z.string()]), text: z.string() });
const startedSignIn = z.object({ challengeId: z.string() });
const verifiedSignIn = z.object({ sessionToken: z.string() });

const WORKER = resolve(import.meta.dirname, "../../../apps/dani-account");
const WRANGLER = resolve(import.meta.dirname, "../../../node_modules/.bin/wrangler");

export interface LocalAccountService {
  readonly origin: string;
  readonly codes: Map<string, string>;
  signIn(email: string): Promise<string>;
  stop(): Promise<void>;
}

async function run(args: string[]): Promise<void> {
  const child = spawn(WRANGLER, args, {
    cwd: WORKER,
    stdio: ["ignore", "ignore", "inherit"],
    env: wranglerEnvironment(),
  });
  const code = await new Promise<number | null>((done) => child.once("close", done));
  if (code !== 0) throw new Error(`wrangler ${args.slice(0, 3).join(" ")} ended with ${code}`);
}

function wranglerEnvironment(): NodeJS.ProcessEnv {
  return { ...process.env, WRANGLER_SEND_METRICS: "false", CI: "1" };
}

export async function startLocalAccountService(options: {
  readonly state: string;
  readonly port: number;
  readonly seed?: string | undefined;
  readonly vars?: Readonly<Record<string, string>>;
}): Promise<LocalAccountService> {
  await mkdir(options.state, { recursive: true });
  const persist = ["--local", "--persist-to", options.state];
  await run(["d1", "migrations", "apply", "dani-account", ...persist]);
  if (options.seed) await run(["d1", "execute", "dani-account", ...persist, "--yes", "--file", options.seed]);

  const codes = new Map<string, string>();
  const mail = createServer((request, response) => {
    let body = "";
    request.on("data", (chunk: Buffer) => {
      body += chunk.toString("utf8");
    });
    request.on("end", () => {
      const message = mailMessage.parse(JSON.parse(body));
      const code = /code is ([A-Z0-9-]+)/u.exec(message.text)?.[1];
      if (code) codes.set(message.to[0], code);
      response.setHeader("content-type", "application/json").end('{"id":"local"}');
    });
  });
  await new Promise<void>((done) => mail.listen(0, "127.0.0.1", done));
  const address = mail.address();
  if (address === null || typeof address === "string") throw new Error("The local mail receiver has no port.");

  const vars = {
    STATE_SECRET: randomUUID(),
    RESEND_API_KEY: "local",
    RESEND_API_URL: `http://127.0.0.1:${address.port}`,
    GOOGLE_CLIENT_ID: "local",
    GOOGLE_CLIENT_SECRET: "local",
    ...options.vars,
  };
  const worker: ChildProcess = spawn(
    WRANGLER,
    [
      "dev",
      "--ip",
      "127.0.0.1",
      "--port",
      String(options.port),
      "--inspector-port",
      "0",
      ...persist,
      ...Object.entries(vars).flatMap(([name, value]) => ["--var", `${name}:${value}`]),
    ],
    { cwd: WORKER, stdio: ["ignore", "ignore", "inherit"], env: wranglerEnvironment() },
  );
  const origin = `http://127.0.0.1:${options.port}`;
  const stop = async () => {
    mail.close();
    if (worker.exitCode !== null) return;
    const closed = new Promise<void>((done) => worker.once("close", () => done()));
    worker.kill();
    await closed;
  };
  for (let attempt = 0; ; attempt += 1) {
    const answer = await fetch(`${origin}/v1/me`).catch(() => null);
    if (answer?.status === 401) break;
    if (attempt === 60 || worker.exitCode !== null) {
      await stop();
      throw new Error("The local account service did not start.");
    }
    await wait(500);
  }

  const post = async <T>(path: string, body: Readonly<Record<string, string>>, schema: z.ZodType<T>): Promise<T> => {
    const response = await fetch(`${origin}${path}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
    if (!response.ok) throw new Error(`${path} answered ${response.status}: ${await response.text()}`);
    return schema.parse(await response.json());
  };
  const signIn = async (email: string) => {
    const { challengeId } = await post("/v1/auth/email/start", { email }, startedSignIn);
    const code = codes.get(email);
    if (!code) throw new Error("The sign-in code did not arrive.");
    return (await post("/v1/auth/email/verify", { challengeId, code }, verifiedSignIn)).sessionToken;
  };
  return { origin, codes, signIn, stop };
}

if (import.meta.main) {
  const [state, port, seed] = process.argv.slice(2);
  if (!state || !port) throw new Error("Pass a state folder, a port and an optional catalog SQL file.");
  const service = await startLocalAccountService({ state: join(state), port: Number(port), seed });
  process.stdout.write(`Account service: ${service.origin}\n`);
  let shown = 0;
  const timer = setInterval(() => {
    if (service.codes.size === shown) return;
    shown = service.codes.size;
    for (const [email, code] of service.codes) process.stdout.write(`code ${email} ${code}\n`);
  }, 500);
  const end = () => {
    clearInterval(timer);
    void service.stop().then(() => process.exit(0));
  };
  process.once("SIGTERM", end);
  process.once("SIGINT", end);
}
