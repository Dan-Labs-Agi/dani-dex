# SEO and structured data

| Route | Status and crawl | Canonical, sitemap |
| --- | --- | --- |
| Public detail | 200 and crawlable | Self-canonical; include |
| Same detail with a tracking parameter | 200 or clean redirect | Clean canonical; exclude parameter URL |
| Page two of an indexable list | 200, real previous and next links | Self-canonical; evaluate sitemap policy independently |
| Removed with no successor | 404 or 410 | No sitemap entry |
| Private view | Authenticate; no public cache | No sitemap entry; crawl metadata is not authorization |
| Facet combinations | Limit crawl and indexation by explicit policy | Include only useful canonical landing pages |

Use a configured public origin and canonical links to build metadata. If the route derives an image per public record, keep personal data out of both image and URL.

```ts
const url = new URL("/guides/quarterly-planning", publicOrigin).href;
const image = new URL("/social/quarterly-planning.png", publicOrigin).href;
const publicMetadata = {
  title: "Quarterly planning guide",
  description: "A step-by-step guide to quarterly planning.",
  alternates: { canonical: url },
  openGraph: {
    type: "article",
    title: "Quarterly planning guide",
    description: "A step-by-step guide to quarterly planning.",
    url,
    images: [{ url: image, width: 1200, height: 630, alt: "Quarterly planning guide" }],
  },
  twitter: { card: "summary_large_image", images: [image] },
};
```

Example of safe inline JSON-LD serialization. The article details must come from the visible public article.

```ts
const jsonLd = JSON.stringify({
  "@context": "https://schema.org",
  "@type": "Article",
  mainEntityOfPage: url,
  headline: publicMetadata.title,
  image: [image],
  datePublished: article.publishedAt,
}).replace(/</g, "\\u003c");
```

Insert that string into an `application/ld+json` script using the framework's safe serialization pattern; do not double-encode the JSON.

For dynamic social assets, use a public record key and a revision derived from the data rendered in the image. Read only published fields. Return not found for an unknown, withdrawn, or private record. Use short recheckable caching when a record can be withdrawn; long immutable caching is appropriate only for content that may stay public. Check long titles, fallback fonts and anonymous requests against the generated endpoint.

- [ ] Verify consecutive list pages have distinct crawlable URLs, a stable sort, and no empty 200 beyond the last page.
- [ ] Check sitemap XML escaping, canonical URLs and real `lastmod` values. Test representative generated variants across locales.
- [ ] Confirm indexability in deployed HTTP headers and HTML. Image-generation and preview endpoints must also handle missing records.

Sources: [Google pagination](https://developers.google.com/search/docs/specialty/ecommerce/pagination-and-incremental-page-loading), [Google sitemaps](https://developers.google.com/search/docs/crawling-indexing/sitemaps/build-sitemap), [Next.js metadata images](https://nextjs.org/docs/app/api-reference/file-conventions/metadata/opengraph-image), [Schema.org Article](https://schema.org/Article).
