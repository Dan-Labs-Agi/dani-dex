import type { McpOperationError } from "./mcp-effects";

const NEVER_CONNECTED_CODES = new Set(["UND_ERR_CONNECT_TIMEOUT", "EAI_AGAIN"]);

export function neverConnected(failure: McpOperationError): boolean {
  const cause = failure.cause instanceof Error ? failure.cause.cause : undefined;
  return cause instanceof Error && "code" in cause && NEVER_CONNECTED_CODES.has(String(cause.code));
}

export function carriesCredential(request: RequestInit): boolean {
  if (request.body !== undefined && request.body !== null) return true;
  return new Headers(request.headers).has("authorization");
}

export function movesToOwnWwwHost(from: URL, to: URL, status: number): boolean {
  if (status !== 307 && status !== 308) return false;
  if (from.protocol !== "https:" || to.protocol !== "https:" || from.port !== to.port) return false;
  if (from.pathname !== to.pathname || from.search !== to.search) return false;
  const ownWww = (bare: string, www: string) => www === `www.${bare}` && !bare.startsWith("www.");
  return ownWww(from.hostname, to.hostname) || ownWww(to.hostname, from.hostname);
}

export function redirected(request: RequestInit, status: number): RequestInit {
  if (status === 307 || status === 308) return request;
  const { body: _body, ...rest } = request;
  return { ...rest, method: "GET" };
}
