import { parse as parseDomain } from "tldts";

export function analyticsDomain(hostname: string): string | undefined {
  const host = hostname.trim().toLowerCase().replace(/\.$/u, "");
  if (!host || host.length > 253) return undefined;
  const parsed = parseDomain(host, { allowPrivateDomains: false, extractHostname: false });
  if (parsed.isIp || !parsed.isIcann || !parsed.domain || isHomeNetwork(parsed.domain)) return undefined;
  return parsed.domain;
}

function isHomeNetwork(domain: string): boolean {
  return domain === "home.arpa" || domain.endsWith(".home.arpa");
}
