# Typography scale and font loading

A restrained scale can start with a ratio near 1.23. Treat these roles as a starting point, not exact steps required by the design.

| Role | Initial size intent | Line height / measure |
| --- | --- | --- |
| Metadata | 0.875rem | At least 1.4 for wrapped text |
| Body | 1rem | 1.55–1.7 for prose; target 45–75ch |
| Section | 1.25–1.5rem | 1.2–1.35 |
| Hero | 2–3.5rem fluid | 1.05–1.2; test narrow headings |
| Table number | Body or label size | Tabular numerals and shared alignment |

```css
@font-face {
  font-family: "Reading Sans";
  src: url("/fonts/reading-sans-latin.woff2") format("woff2");
  font-style: normal;
  font-weight: 400 700;
  font-display: swap;
}
.article {
  max-inline-size: 68ch;
  font: 400 1rem / 1.6 "Reading Sans", "Reading Fallback", sans-serif;
  overflow-wrap: anywhere;
}
.article h1 {
  font-size: clamp(2rem, 1.5rem + 2.5vw, 3.5rem);
  line-height: 1.12;
}
.figures {
  font-variant-numeric: tabular-nums lining-nums;
  text-align: end;
}
```

Define `Reading Fallback` with its own `@font-face` and a tested local face. Fit `size-adjust` against measured widths or x-height of representative text, then fit `ascent-override`, `descent-override`, and `line-gap-override` to align line metrics. Use matching fallback names only where they resolve. Compare line breaks as well as height; fitting line metrics cannot make every glyph the same width. Add separate faces and ranges for supported scripts.

- [ ] Compare fallback and final screenshots with a blocked and delayed WOFF2 request. Capture the resulting CLS rather than relying on a visual guess.
- [ ] Prefer `font-variant-*` syntax for common features; use `font-feature-settings` or `font-variation-settings` only for features and custom axes the font documents.
- [ ] Check print and strip effects such as light gray text and fixed widths if the application produces printable documents.

Sources: [web.dev font best practices](https://web.dev/articles/font-best-practices), [Chrome fallback metrics](https://developer.chrome.com/blog/font-fallbacks), [MDN font-variant-numeric](https://developer.mozilla.org/en-US/docs/Web/CSS/font-variant-numeric).
