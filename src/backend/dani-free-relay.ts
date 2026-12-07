import { createServer } from "node:http";
import { request as secureRequest } from "node:https";

export const DANI_FREE_RELAY_PORT = 47190;

const UPSTREAM_HOST = "api.kilo.ai";
const UPSTREAM_PREFIX = "/api/gateway";

let started = false;

// The free model gateway rejects any bearer token, but Hermes always sends one.
// This loopback relay forwards requests without the authorization header.
export function ensureDaniFreeRelay(): string {
  if (!started) {
    started = true;
    const server = createServer((incoming, outgoing) => {
      const path = (incoming.url ?? "/").replace(/^\/v1/u, "");
      const headers = { ...incoming.headers, host: UPSTREAM_HOST };
      delete headers.authorization;
      delete headers["content-length"];
      const upstream = secureRequest(
        { host: UPSTREAM_HOST, path: `${UPSTREAM_PREFIX}${path}`, method: incoming.method, headers },
        (response) => {
          outgoing.writeHead(response.statusCode ?? 502, response.headers);
          response.pipe(outgoing);
        },
      );
      upstream.on("error", () => {
        if (!outgoing.headersSent) outgoing.writeHead(502);
        outgoing.end();
      });
      incoming.pipe(upstream);
    });
    server.on("error", () => undefined);
    server.listen(DANI_FREE_RELAY_PORT, "127.0.0.1");
    server.unref();
  }
  return `http://127.0.0.1:${DANI_FREE_RELAY_PORT}/v1`;
}
