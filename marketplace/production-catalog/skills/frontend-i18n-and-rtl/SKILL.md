---
name: frontend-i18n-and-rtl
description: Internationalize or audit a frontend when translation, plural and gender rules, number and date formats, locale routing, bidirectional text, or RTL layout are required.
---

# Internationalization and RTL

1. Inventory visible text, validation, alternative text, document titles, announcements, invoices and routing. Use the repository catalog pipeline. Keep sentence-level messages with stable keys and translator context. Do not concatenate words or interpolate untranslated sentence fragments.
2. Use ICU plural and select for grammar. Supply `other` for every branch and delegate locale-specific plural categories to the formatter. Do not infer gender from identity data; use neutral copy or a reviewed opt-in when grammar requires it. Isolate argument values, and use rich-text placeholders that map to trusted UI elements rather than translator HTML.
3. Use `Intl.NumberFormat`, `Intl.DateTimeFormat` and `Intl.RelativeTimeFormat` with explicit locale, currency and time zone where relevant. Distinguish a calendar date from an instant. Keep original amounts, units and timestamps in data, not their translated strings. Share locale and zone with the server to avoid hydration differences.
4. Choose a URL and fallback policy before implementation. Use a locale segment for shareable localized pages; preserve target on language change. Set document `lang` and `dir` from supported locale metadata. Resolve explicit URL and user choice before browser guesses, and avoid redirect loops.
5. Use logical properties and preserve DOM order. Wrap unknown-direction values in `bdi` or use `dir="auto"` at the content boundary. Mirror reading-direction arrows, not clocks, media controls or brand marks. Keep fixed-direction identifiers readable.
6. Budget at least 35% expansion as a first stress test, not a maximum. Pseudolocalize, include short labels that expand more, and verify actual Arabic or Hebrew plus a language with different script and break behavior.

## Verify

- [ ] Test zero, one, two, fractional quantities, dates near midnight, currency, relative labels and missing translation fallback.
- [ ] Verify deep links, preferred locale, Back/Forward, language switch, document metadata, and no hydration mismatch.
- [ ] Exercise RTL with LTR emails, mixed-language content, long labels and narrow layout. Compare focus order and directional icons.

See [internationalization and RTL checklist](references/i18n-and-rtl-checklist.md).
