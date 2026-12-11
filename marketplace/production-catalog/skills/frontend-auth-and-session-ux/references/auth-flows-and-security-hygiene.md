# Auth flows and security hygiene

Separate default navigation from safe return routing. In Next.js, validate on the server with the application's trusted origin rather than a forwarded header. A route allowlist is the primary restriction; use application routing rules for localized or nested destinations.

```ts
const defaultReturn = "/dashboard";
const allowedRoots = ["/dashboard", "/projects", "/settings"];

function safeReturn(input: string, origin: string) {
  if (!input.startsWith("/") || input.startsWith("//")) return defaultReturn;
  try {
    const url = new URL(input, origin);
    if (url.origin !== origin) return defaultReturn;
    const permitted = allowedRoots.some((root) =>
      url.pathname === root || url.pathname.startsWith(root + "/"),
    );
    return permitted ? url.pathname + url.search : defaultReturn;
  } catch {
    return defaultReturn;
  }
}
```

Keep the target within pages guaranteed not to redirect to arbitrary user input. Store only approved query parameters if return links may contain sensitive values.

| Flow | Frontend state | Server contract |
| --- | --- | --- |
| OAuth/OIDC callback | Show progress then original destination or safe fallback | Verify callback, PKCE and session binding; establish session before redirect |
| Passkey canceled | Restore focus, explain alternate sign-in | Bind and expire challenge; verify origin and relying party |
| Magic link requested | Generic sent message without account enumeration | TTL, single use, rate limiting; avoid consuming on prefetch |
| Refreshing | Stable shell; disable only operations requiring a valid session | Serialize or safely handle token rotation and invalidate old sessions |
| Forbidden resource | Clear denial with supported next action | Authorize by actor, tenant, operation and resource |
| Account switch | Label target identity and wait before showing private results | Issue or select the intended session and enforce isolation |

- [ ] For cookies, check domain/path, expiry, HTTPS and actual callback behavior. Test POSTs with a missing or invalid anti-CSRF signal.
- [ ] Inspect logs, analytics, browser storage and callback/referrer behavior for credentials. Sign-out and account switch must clean up watches, requests and private stores.
- [ ] With two tabs and two identities, force an old response to arrive after switching. It must not populate the new user's cache.

Sources: [OWASP session management](https://cheatsheetseries.owasp.org/cheatsheets/Session_Management_Cheat_Sheet.html), [OAuth Security BCP](https://www.rfc-editor.org/rfc/rfc9700.html), [WebAuthn](https://www.w3.org/TR/webauthn-3/).
