import { createServer } from "node:http";
import { request as secureRequest } from "node:https";
import { isDynamicRecord } from "@openbot/contracts/runtime-values";

export const DANI_FREE_RELAY_PORT = 47190;

const UPSTREAM_HOST = "api.kilo.ai";
const UPSTREAM_PREFIX = "/api/gateway";
// Hermes only ever sees the branded ids; the relay maps each one to its upstream free route.
export const DANI_FREE_MODEL = "dani/auto";
const DANI_FREE_ROUTES = [
  { branded: "dani/auto", upstream: "kilo-auto/free" },
  { branded: "dani/auto-2", upstream: "nvidia/nemotron-3-ultra-550b-a55b:free" },
  { branded: "dani/auto-3", upstream: "openrouter/free" },
] as const;

function daniFreeRoute(model: unknown) {
  return typeof model === "string" ? DANI_FREE_ROUTES.find((route) => route.branded === model) : undefined;
}

function daniFreeUpstreamRoute(id: unknown) {
  return typeof id === "string" ? DANI_FREE_ROUTES.find((route) => route.upstream === id) : undefined;
}

let started = false;
let starting = false;

// The free model gateway rejects any bearer token, but Hermes always sends one.
// This loopback relay forwards requests without the authorization header.
// It also rebrands the model id, so no upstream name reaches the app or the agent.
export function ensureDaniFreeRelay(): string {
  if (!started && !starting) {
    starting = true;
    const server = createServer((incoming, outgoing) => {
      const path = (incoming.url ?? "/").replace(/^\/v1/u, "");
      const chunks: Buffer[] = [];
      incoming.on("data", (chunk: Buffer) => chunks.push(chunk));
      incoming.on("end", () => {
        let body = Buffer.concat(chunks);
        if (body.length > 0 && String(incoming.headers["content-type"] ?? "").includes("json")) {
          try {
            const parsed = JSON.parse(body.toString("utf8"));
            if (isDynamicRecord(parsed)) {
              const route = daniFreeRoute(parsed.model);
              if (route) body = Buffer.from(JSON.stringify({ ...parsed, model: route.upstream }));
            }
          } catch {
            // Forward the body unchanged.
          }
        }
        const headers: Record<string, string | string[] | undefined> = {
          ...incoming.headers,
          host: UPSTREAM_HOST,
        };
        delete headers.authorization;
        delete headers["content-length"];
        if (body.length > 0) headers["content-length"] = String(body.length);
        const rebrand = path === "/models" && incoming.method === "GET";
        const upstream = secureRequest(
          { host: UPSTREAM_HOST, path: `${UPSTREAM_PREFIX}${path}`, method: incoming.method, headers },
          (response) => {
            if (!rebrand) {
              outgoing.writeHead(response.statusCode ?? 502, response.headers);
              response.pipe(outgoing);
              return;
            }
            const inChunks: Buffer[] = [];
            response.on("data", (chunk: Buffer) => inChunks.push(chunk));
            response.on("end", () => {
              let out = Buffer.concat(inChunks);
              try {
                const parsed = JSON.parse(out.toString("utf8"));
                if (isDynamicRecord(parsed) && Array.isArray(parsed.data)) {
                  const data = parsed.data.map((entry: unknown) => {
                    if (!isDynamicRecord(entry)) return entry;
                    const route = daniFreeUpstreamRoute(entry.id);
                    return route ? { ...entry, id: route.branded, name: "Dani Free Auto" } : entry;
                  });
                  out = Buffer.from(JSON.stringify({ ...parsed, data }));
                }
              } catch {
                // Send the upstream body unchanged.
              }
              const outHeaders = { ...response.headers };
              delete outHeaders["content-length"];
              delete outHeaders["content-encoding"];
              outgoing.writeHead(response.statusCode ?? 502, outHeaders);
              outgoing.end(out);
            });
          },
        );
        upstream.on("error", () => {
          if (!outgoing.headersSent) outgoing.writeHead(502);
          outgoing.end();
        });
        if (body.length > 0) upstream.write(body);
        upstream.end();
      });
    });
    server.on("error", () => {
      starting = false;
    });
    server.listen(DANI_FREE_RELAY_PORT, "127.0.0.1", () => {
      started = true;
      starting = false;
    });
    server.unref();
  }
  return `http://127.0.0.1:${DANI_FREE_RELAY_PORT}/v1`;
}
