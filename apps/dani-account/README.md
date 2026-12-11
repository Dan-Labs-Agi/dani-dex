# dani-account

Cloudflare Worker at auth.dani.danlab.dev. Google sign-in (same account on mobile and desktop) plus per-user sync in D1.

- `GET /v1/google/start?redirect=dani-dex://auth` starts sign-in. Redirect must be `dani-dex://...` or `http://127.0.0.1|localhost`.
- `GET /v1/google/callback` is the Google OAuth redirect URI. Returns to the app with `#token=<session>`.
- `GET /v1/me`, `POST /v1/logout`.
- `GET /v1/restore` full restore, `GET /v1/sync?since=<ts>` changes.
- `PUT|DELETE /v1/sync/<kind>/<id>` with `{data, version}`. Kinds: settings, agent, provider-config, conversation. Secrets and provider tokens are never synced.

Deploy: create D1 `dani-account`, set `database_id`, `wrangler secret put GOOGLE_CLIENT_ID|GOOGLE_CLIENT_SECRET|STATE_SECRET`, `npm run migrate && npm run deploy`.

## Proving a route before deploying it

`scripts/free-pool-local-proof.sh` runs this Worker on a local workerd instance with the real
provider keys and a throwaway session, and posts the body the app's loopback proxy actually
sends. Use it before any deploy of a route that spends a key: it catches a route that answers
404, a body shape the caller does not send, a key that is dead, and a vendor name leaking into
a response, none of which a unit test sees and all of which cost a deploy to find out.

```
# apps/dani-account/.dev.vars (gitignored) holds the keys:
#   FREEA_KEY_1..5 and, as production sets it, FREE_POOL_ORDER=freeai-1,freeai-2,freeai-3,freeai-4,freeai-5
apps/dani-account/scripts/free-pool-local-proof.sh            # the configured order
apps/dani-account/scripts/free-pool-local-proof.sh --each     # each account on its own
apps/dani-account/scripts/free-pool-local-proof.sh --fail-first  # first account broken, next must answer
```

It touches only a local D1 and a local port: no deploy, no remote database, no secret in a log.
Keys live in `.dev.vars` and are never committed; a key in a download is a public key.
