# Conversion and metadata checklist

| Section | Make clear | Check before shipping |
| --- | --- | --- |
| Hero | Outcome, buyer, primary action | CTA names the real next step |
| Proof | One representative workflow and result | Poster works without hydration; supplied data contains no private details |
| Trust | Evidence near the relevant objection | Quotes, permissions, and numbers have sources |
| Pricing | Unit, currency, period, terms, and limits | Monthly equivalent is separate from amount charged |
| Close | One action and the answer to the last objection | Focus is visible, link works, sticky UI does not obscure content |

Example head for a product home page. Use real URLs and text in production. Omit properties and structured-data types that the visible content does not justify.

```html
<title>Quota Board — Track team sales targets</title>
<meta name="description" content="Track sales targets and see each team's progress in one view.">
<link rel="canonical" href="https://quota.example/">
<meta property="og:type" content="website">
<meta property="og:title" content="Quota Board — Track team sales targets">
<meta property="og:description" content="See each team's progress in one view.">
<meta property="og:url" content="https://quota.example/">
<meta property="og:image" content="https://quota.example/share.png">
<meta property="og:image:alt" content="Quota Board showing progress toward a team sales target">
<script type="application/ld+json">
{
  "@context": "https://schema.org",
  "@type": "WebSite",
  "name": "Quota Board",
  "url": "https://quota.example/"
}
</script>
```

Serialize structured data safely when templating. Escape `<` in JSON embedded in HTML so input cannot close the script element. Do not invent ratings or add an offer whose price differs from the page.

| Starting lab budget | How to check |
| --- | --- |
| FCP < 1 s | Declare device, network, CPU and region; median of at least five cold navigations |
| Initial JavaScript ≤ 75 KiB compressed | Count scripts fetched before useful hero content; revise budget with evidence |
| LCP ≤ 2.5 s; CLS ≤ 0.1 | Check field p75 by device when available; diagnose with production lab traces |

- [ ] Use accurate hero image `sizes`, `srcset`, width and height. Do not lazy-load the LCP image. Avoid preloading multiple candidates that compete.
- [ ] Test share preview and structured data on the public URL. Inspect response status, canonical, indexability, and the share image without a session.
- [ ] Verify a conversion only records after confirmation and a retry does not count twice. Segment acquisition source and device to catch mix changes; keep event payloads free of personal data.

Further reading: [web.dev optimizing LCP](https://web.dev/articles/optimize-lcp), [Open Graph protocol](https://ogp.me/), [Google structured data policies](https://developers.google.com/search/docs/appearance/structured-data/sd-policies).
