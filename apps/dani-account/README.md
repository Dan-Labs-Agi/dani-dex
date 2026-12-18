# dani-account

Cloudflare Worker at auth.dani.danlab.dev. Google sign-in (same account on mobile and desktop) plus per-user sync in D1.

- `GET /v1/google/start?redirect=dani-dex://auth` starts sign-in. Redirect must be `dani-dex://...` or `http://127.0.0.1|localhost`.
- `GET /v1/google/callback` is the Google OAuth redirect URI. Returns to the app with `#token=<session>`.
- `GET /v1/me`, `POST /v1/logout`.
- `GET /v1/restore` full restore, `GET /v1/sync?since=<ts>` changes.
- `PUT|DELETE /v1/sync/<kind>/<id>` with `{data, version}`. Kinds: settings, agent, provider-config, conversation. Secrets and provider tokens are never synced.

Deploy: create D1 `dani-account`, set `database_id`, `wrangler secret put GOOGLE_CLIENT_ID|GOOGLE_CLIENT_SECRET|STATE_SECRET`, then
`npm run deploy`. That command reads the applied migrations out of D1, applies anything pending, reads it again, and only
then deploys. It stops without deploying if a migration is still unapplied, or if the applied history cannot be read at all.
`npm run migrate:check` reports the same thing without applying or deploying; `npm run deploy:raw` is the ungated
`wrangler deploy` and skips the check entirely.
