---
name: frontend-auth-and-session-ux
description: Design or repair sign-in, sign-out, session refresh, protected routes, and account switching for web apps that use OAuth, OIDC, passkeys, magic links, or role-based access.
---

# Frontend auth and session UX

1. Map signed-out, establishing, signed-in, reauth-required, denied, expired and account-switching states. Identify server endpoints, cache boundaries, and which identity each view represents. Use the server to establish authority; a client auth gate is feedback, not authorization.
2. Prefer the platform's established auth library and documented provider flows. For OIDC use authorization code with PKCE, validate state and nonce where applicable, and use exact registered callbacks. For passkeys preserve OS prompts, cancellation, recovery and tenant context. For magic links use short-lived, single-use tokens, generic send confirmation, and a flow that does not consume credentials on link previews.
3. Use a secure server-managed session with appropriately scoped `Secure`, `HttpOnly` and `SameSite` cookies where the architecture permits. Verify CSRF defenses on state-changing requests; SameSite alone is not the complete policy. Render untrusted text as text, avoid dangerous HTML sinks, keep tokens out of URLs after callback exchange and out of browser storage, and stage a nonce-based CSP with report-only first.
4. Refresh once per session at a time and handle rotated token races across tabs or instances in the session owner. Keep safe cached views stable during refresh; do not flash a login screen. Replay only safe or explicitly idempotent requests. On definitive expiry, stop retries, clear sensitive state and offer reauth with a safe return path.
5. Gate UI actions with named capabilities and feature flags, but check the live identity and resource on the server. A 401 means the session may need reauth; a 403 means signed-in but denied. Do not switch identity or redirect to login on every 403.
6. On account switch, confirm the account and workspace, stop old requests, partition or clear all identity-bound caches, and ignore late responses from the old session. Sign out server-side and clear private state across tabs. Never retain or display private data while the next identity is unresolved.

## Verify

- [ ] Test provider cancel, existing and new account, passkey fallback, consumed and expired link, denied permission and unchanged destination.
- [ ] Test concurrent refresh, cross-tab sign-out, account switch with a late old response, and reauth from a protected route.
- [ ] Verify cookies and redirect rules, real mutation authorization, CSP reports and redaction. Check keyboard and screen reader feedback.

See [auth flows and security hygiene](references/auth-flows-and-security-hygiene.md).
