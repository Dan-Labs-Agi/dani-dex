# Join page

The page an invited person lands on after clicking the link in the Dani Dex
invitation email: `https://dani.danlab.dev/join`.

It is a single static `index.html` with no build step. It reads `server`,
`invite`, `fingerprint` and `api` from the query string, and talks only to
`https://auth.dani.danlab.dev` (the API base is pinned in the page; a crafted
`?api=` pointing anywhere else is ignored, so an invitation link cannot be
used to harvest a sign-in code).

Flow: `POST /v2/remote/invites/preview` -> `POST /v1/auth/email/start` ->
`POST /v1/auth/email/verify` -> `POST /v2/remote/invites/accept`.

## Publishing

The live copy is a static file in the Cloudflare Pages project that serves
`dani.danlab.dev`, at `/join/index.html`. `/join` answers with a 308 to
`/join/`, and the query string survives that redirect, so links written as
`/join?...` keep working.

The worker at `auth.dani.danlab.dev` must allow this origin
(`apps/dani-account/src/index.ts`, `JOIN_PAGE_ORIGINS`). If that allow is
missing the page still loads but every call fails and the page shows
"We cannot reach Dani right now" - which is what it looked like on
2026-12-11 until the worker was redeployed with the allow.
