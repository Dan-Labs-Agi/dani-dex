# Responsive layout patterns

Include the viewport meta tag with `width=device-width, initial-scale=1, viewport-fit=cover` only when the page needs full-bleed safe-area behavior. Do not disable user zoom.

```css
.shell {
  min-block-size: 100vh;
  min-block-size: 100svh;
  display: grid;
  grid-template-columns: minmax(0, 1fr);
}
.nav-drawer {
  max-block-size: 100vh;
  max-block-size: 100dvh;
  overflow: auto;
  padding-block-start: max(1rem, env(safe-area-inset-top, 0px));
  padding-block-end: max(1rem, env(safe-area-inset-bottom, 0px));
  padding-left: max(1rem, env(safe-area-inset-left, 0px));
  padding-right: max(1rem, env(safe-area-inset-right, 0px));
}
.nav-action {
  min-inline-size: 44px;
  min-block-size: 44px;
}
.promo-slot {
  container: promo / inline-size;
}
@container promo (inline-size >= 34rem) {
  .promo {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 1rem;
  }
}
```

Safe-area inset names represent physical edges. Keep a base padding value and do not map left to inline start in an RTL document.

```html
<picture>
  <source media="(width >= 64rem)" width="1200" height="750"
    srcset="/images/map-wide-640.jpg 640w, /images/map-wide-1200.jpg 1200w"
    sizes="(width >= 80rem) 36rem, 45vw">
  <img src="/images/map-square-480.jpg" width="480" height="480"
    srcset="/images/map-square-480.jpg 480w, /images/map-square-960.jpg 960w"
    sizes="calc(100vw - 2rem)" alt="Map of the service area">
</picture>
```

| Condition | Preferred response |
| --- | --- |
| Narrow app shell | Move secondary navigation behind a labeled trigger |
| Same viewport, narrower card | Let its named container stack the content |
| Dynamic browser chrome | Choose stable or dynamic block size based on panel behavior |
| On-screen keyboard | Check the focused field and submit action remain reachable |
| Landscape cutout | Protect both physical inline edges with safe-area padding |

- [ ] Verify a 320 CSS pixel layout where the browser platform supports it, and separately test the supported product minimum. Keep tabular or map-specific overflow local.
- [ ] Check a long navigation label at 200% text zoom before setting a threshold. Reserve space for any sticky footer.
- [ ] Cross a breakpoint with navigation open and check keyboard focus after it closes.

Sources: [MDN container queries](https://developer.mozilla.org/en-US/docs/Web/CSS/CSS_containment/Container_queries), [WebKit safe areas](https://webkit.org/blog/7929/designing-websites-for-iphone-x/), [web.dev viewport units](https://web.dev/blog/viewport-units), [Jake Archibald on responsive images](https://jakearchibald.com/2015/anatomy-of-responsive-images/).
