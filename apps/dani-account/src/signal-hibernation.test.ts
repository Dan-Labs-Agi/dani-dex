import { webcrypto } from "node:crypto";
import { fileURLToPath } from "node:url";
import { type DynamicRecord, isDynamicRecord } from "@dani-dex/contracts/runtime-values";
import { build } from "esbuild";
import { convertV4MiniflareOptions, Miniflare } from "miniflare";
import { afterAll, beforeAll, expect, it } from "vitest";

/**
 * The room carries every socket's role in its attachment instead of instance fields, so it can hibernate while
 * sockets stay open. These tests drive the room the way a client does and check the thing hibernation usually
 * breaks: after a client drops and reconnects, the room still finds the host.
 */
let worker: Miniflare;
let privateJwk: JsonWebKey;

const b64u = (bytes: Uint8Array) => Buffer.from(bytes).toString("base64url");

async function ticket(claims: DynamicRecord): Promise<string> {
  const key = await webcrypto.subtle.importKey("jwk", privateJwk, { name: "ECDSA", namedCurve: "P-256" }, false, [
    "sign",
  ]);
  const head = b64u(new TextEncoder().encode(JSON.stringify({ alg: "ES256", typ: "JWT", kid: "dani-remote-1" })));
  const body = b64u(
    new TextEncoder().encode(
      JSON.stringify({
        ...claims,
        aud: "openbot-remote",
        jti: crypto.randomUUID(),
        iat: Math.floor(Date.now() / 1000),
        exp: Math.floor(Date.now() / 1000) + 600,
      }),
    ),
  );
  const sig = await webcrypto.subtle.sign(
    { name: "ECDSA", hash: "SHA-256" },
    key,
    new TextEncoder().encode(`${head}.${body}`),
  );
  return `${head}.${body}.${b64u(new Uint8Array(sig))}`;
}

function frames(socket: WebSocket): unknown[] {
  const seen: unknown[] = [];
  socket.addEventListener("message", (message) => seen.push(JSON.parse(String(message.data))));
  return seen;
}

/** A frame the room sent, found by its type and optionally by the connection id it names. */
const frame = (seen: unknown[], type: string, connectionId?: string) =>
  seen.find(
    (entry) =>
      isDynamicRecord(entry) &&
      entry.type === type &&
      (connectionId === undefined || entry.connectionId === connectionId),
  );

async function waitFor<T>(read: () => T | undefined, what: string): Promise<T> {
  for (let i = 0; i < 200; i += 1) {
    const value = read();
    if (value !== undefined) return value;
    await new Promise((resolve) => setTimeout(resolve, 25));
  }
  throw new Error(`Timed out waiting for ${what}.`);
}

async function open(query: string): Promise<{ socket: WebSocket; seen: unknown[] }> {
  const response = await worker.dispatchFetch(`https://auth.dani.danlab.dev/v1/signal?${query}`, {
    headers: { upgrade: "websocket" },
  });
  expect(response.status).toBe(101);
  const socket = response.webSocket;
  if (!socket) throw new Error("The room did not upgrade the request.");
  socket.accept();
  return { socket, seen: frames(socket) };
}

beforeAll(async () => {
  const output = await build({
    entryPoints: [fileURLToPath(new URL("index.ts", import.meta.url))],
    bundle: true,
    format: "esm",
    write: false,
  });
  const [bundle] = output.outputFiles;
  if (!bundle) throw new Error("Missing Worker bundle.");
  const signing = await webcrypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]);
  privateJwk = await webcrypto.subtle.exportKey("jwk", signing.privateKey);
  worker = new Miniflare(
    convertV4MiniflareOptions({
      workers: [
        {
          modules: [{ type: "ESModule", path: "worker.mjs", contents: bundle.text }],
          name: "dani-account",
          compatibilityDate: "2024-11-01",
          d1Databases: { DB: "local-account" },
          durableObjects: { SIGNAL: { className: "SignalRoom", useSQLite: true } },
          bindings: { REMOTE_TICKET_PRIVATE_JWK: JSON.stringify(privateJwk) },
        },
      ],
    }),
  );
});

afterAll(async () => {
  await worker.dispose();
});

it("keeps the host across a client disconnect and reconnect", async () => {
  const hostToken = await ticket({ role: "host", hostId: "h1", userId: "u1", authEpoch: 1 });
  const host = await open("host=h1");
  host.socket.send(JSON.stringify({ type: "hello", version: 1, peer: "host", token: hostToken }));
  expect(await waitFor(() => frame(host.seen, "ready"), "host ready")).toMatchObject({
    type: "ready",
  });

  const first = await open("host=h1");
  const firstToken = await ticket({ role: "client", cid: "c1", userId: "u1", sessionId: "s1" });
  first.socket.send(JSON.stringify({ type: "hello", version: 1, peer: "client", token: firstToken }));
  expect(await waitFor(() => frame(first.seen, "ready"), "first client ready")).toMatchObject({
    type: "ready",
    connectionId: "c1",
  });
  expect(await waitFor(() => frame(host.seen, "peer-ready", "c1"), "peer-ready")).toMatchObject({
    type: "peer-ready",
    connectionId: "c1",
  });

  first.socket.close(1000, "gone");
  expect(await waitFor(() => frame(host.seen, "disconnect", "c1"), "disconnect")).toMatchObject({
    type: "disconnect",
    connectionId: "c1",
  });

  const second = await open("host=h1");
  const secondToken = await ticket({ role: "client", cid: "c2", userId: "u1", sessionId: "s1" });
  second.socket.send(JSON.stringify({ type: "hello", version: 1, peer: "client", token: secondToken }));
  expect(await waitFor(() => frame(second.seen, "ready"), "second client ready")).toMatchObject({
    type: "ready",
    connectionId: "c2",
  });
  expect(await waitFor(() => frame(host.seen, "peer-ready", "c2"), "peer-ready after reconnect")).toMatchObject({
    type: "peer-ready",
    connectionId: "c2",
  });

  // The host is the socket it always was: a reconnecting client must not displace it.
  expect(host.socket.readyState).toBe(1);
  second.socket.close(1000, "done");
  host.socket.close(1000, "done");
}, 20_000);
