/** The loopback redirect that ends the browser's part of the sign-in. */
const PATH = "GET /auth/callback?";

function query(line: string): Map<string, string> {
  const search = (line.split(" ")[1] ?? "").split("#")[0] ?? "";
  const values = new Map<string, string>();
  for (const pair of search.slice(search.indexOf("?") + 1).split("&")) {
    const [name = "", ...rest] = pair.split("=");
    try {
      const key = decodeURIComponent(name.replaceAll("+", " "));
      if (!values.has(key)) values.set(key, decodeURIComponent(rest.join("=").replaceAll("+", " ")));
    } catch {
      // A badly encoded parameter counts as missing.
    }
  }
  return values;
}

/**
 * What a request line says. Null for any request that isn't this sign-in's redirect, and a null
 * `code` when the owner declined.
 */
export function callbackCode(line: string, state: string): { code: string | null } | null {
  if (!line.startsWith(PATH)) return null;
  const values = query(line);
  if (values.get("state") !== state) return null;
  const code = values.get("code");
  return { code: code?.trim() && !values.has("error") ? code : null };
}

/**
 * The redirect only brings the app back to the front. It never carries the callback's parameters. With
 * null there is none: the iOS app is in front already, around the browser.
 */
export function callbackResponse(body: string, returnTo: string | null): string {
  return (
    `HTTP/1.1 ${returnTo === null ? "200 OK" : `302 Found\r\nLocation: ${returnTo}`}\r\nCache-Control: no-store\r\nReferrer-Policy: no-referrer\r\n` +
    "Content-Type: text/plain; charset=utf-8\r\nConnection: close\r\n" +
    `Content-Length: ${new TextEncoder().encode(body).length}\r\n\r\n${body}`
  );
}
