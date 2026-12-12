# Landing site

The static build served at `https://dani.danlab.dev`.

This directory holds the build as it is deployed, so a change to the page is a reviewable diff
instead of a hand-patched bundle on someone's laptop. It is not wired to any deploy: nothing here
publishes anything, and no workflow reads it.

## Where the live site actually comes from

`dani.danlab.dev` is served by the Cloudflare Pages project `dani-landing` (domains
`dani.danlab.dev` and `dani-landing-5yk.pages.dev`). That project has **no git source** - the
Pages API reports `source: null` - and every deployment in its history is type `ad_hoc`, meaning
somebody uploaded built files directly, with an empty commit hash. The repository's own deploy job
(`Deploy Cloudflare production` in `.github/workflows/ci.yml`) is switched off behind the
repository variable `CLOUDFLARE_PRODUCTION_DEPLOY` and needs a production token this repository does
not have.

So until the Pages project is connected to this repository, this directory is a record of the
build, not the source of it.

## What is in here

A Next.js static export: `index.html`, `index.txt` (the flight data the client router reads),
`_next/static/chunks/*`, and the asset directories `assets/`, `glasses/`, `integrations/`,
`supporters/`, plus `privacy/` and `terms/`.

`index.html`, `index.txt` and the main chunk all carry the same copy. The page hydrates from
`_next/static/chunks/34pj1qg3w-t4p.js`, so editing the HTML alone does not change what a visitor
sees: the browser paints the server HTML and then replaces it with the chunk's version. Change all
three, or React reports error #418 (hydration mismatch) and the page flickers between two texts.

Cloudflare's `/cdn-cgi/scripts/.../email-decode.min.js` is injected by the CDN at request time and
is deliberately not committed here.

## Provenance

Pulled on 12 December 2026 from Pages deployment `4e6d8786-8b97-4660-921c-71af64008db4`
(`https://4e6d8786.dani-landing-5yk.pages.dev`), created 10 December 2026 at 22:54 UTC, branch
`main`, environment `production`. That is the build `dani.danlab.dev` was serving at the time. It
is committed unmodified.

The Pages API does not expose a file manifest, so the build was fetched by crawling from the
deployment root: every same-origin reference in the HTML, the CSS, the chunks and the flight data,
following redirects. `privacy` and `terms` answer 308 to their trailing-slash form, so both were
fetched directly. 34 files, about 1.1 MB. Any file the crawl could not reach from the page would be
missing here; a byte-for-byte comparison against a deployment artifact is not possible through the
API.

## Deploying a change by hand

Only when someone with the rights to the live site asks for it:

    CLOUDFLARE_API_TOKEN=... CLOUDFLARE_ACCOUNT_ID=a2f714474bf94011597fd5cd1a92b56b \
      wrangler pages deploy apps/landing --project-name dani-landing \
      --branch <branch> --commit-dirty=true

`--branch main` publishes straight to `dani.danlab.dev`. Any other branch creates a preview
deployment with its own URL and leaves production alone, which is what you want for anything that
has not been approved.
