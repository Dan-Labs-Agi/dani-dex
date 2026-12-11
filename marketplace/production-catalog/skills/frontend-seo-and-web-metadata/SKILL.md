---
name: frontend-seo-and-web-metadata
description: Audit or implement technical SEO when public routes need crawlable markup, canonical links, valid structured data, sitemaps, or accurate Open Graph and X cards.
---

# Frontend SEO and web metadata

1. Inventory route families, HTTP statuses, languages, canonical targets and intended indexability. Inspect the server response and rendered content. Put meaningful headings, landmarks, links and main content in HTML. Ensure crawlers can follow real anchors without typing into a form or scrolling to generate the only next link.
2. Emit a single absolute canonical per indexable route using a trusted origin. Keep redirects, canonical, internal links and sitemap consistent. Give each useful pagination URL its own canonical and accessible links. Do not canonicalize all pages to page one or serve a success response for missing content.
3. Generate a unique title, description, Open Graph and X card for each indexable page where appropriate. Build dynamic social images from public, verified data; set dimensions, correct content type, accessible alternative text and stable cache behavior. Check preview fetches without cookies and from supported user agents.
4. Generate JSON-LD from visible claims and validated data. Select Schema.org types by page purpose and target platform eligibility. Escape the serialized data correctly if embedding in HTML. Do not add fabricated reviews, hidden prices, or structured-data fields the visible page contradicts.
5. Keep `robots.txt` for crawl control, not authorization or assured de-indexing. Use a reachable `noindex` where removal is intended and enforce authentication for private content. Include only public canonical URLs in XML sitemaps. Use meaningful modification dates, size limits and an index when splitting sitemaps.
6. Treat Core Web Vitals as page experience signals, not a guarantee of rankings. Report search visibility, crawl errors, field performance and content changes separately. Do not trade useful content for an artificial lab score.

## Verify

- [ ] Check HTTP status, headers, canonical, links, locale alternates and structured data for representative pages, including missing and paginated routes.
- [ ] Fetch robots, sitemap and social assets anonymously. Verify no private or staging routes leak and the social previews agree with the page.
- [ ] Use structured-data tools and available search console coverage; report field performance percentiles without claiming a ranking effect from a local test.

See [SEO and structured data](references/seo-and-structured-data.md).
