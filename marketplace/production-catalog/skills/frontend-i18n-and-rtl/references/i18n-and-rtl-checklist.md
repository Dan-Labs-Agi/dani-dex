# Internationalization and RTL checklist

An English ICU message can add an explicit zero case without assuming other languages only use one and other. Let each translation define the necessary categories.

```text
{count, plural, =0 {No files selected} one {# file selected} other {# files selected}}
{salutation, select, formal {Welcome, {name}} other {Hello, {name}}}
```

Prefer neutral copy. If translators require grammar-specific branches, document the exact sanctioned inputs and provide a neutral fallback for unknown values.

```ts
const amount = new Intl.NumberFormat(locale, { style: "currency", currency });
const date = new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeZone });
const relative = new Intl.RelativeTimeFormat(locale, { numeric: "auto" });

const invoiceAmount = amount.format(invoice.total);
const createdOn = date.format(new Date(invoice.createdAt));
const dueTomorrow = relative.format(1, "day");
```

Use a date-only type for birthdays and billing dates; constructing an instant from a date-only string and formatting in another zone can shift the displayed day. Unit conversions such as cents to dollars belong at the display boundary and must respect the currency.

```html
<span>Assigned to <bdi dir="auto">name@example.test</bdi></span>
```

```css
.row {
  margin-inline: auto;
  padding-block: 0.75rem;
  padding-inline: 1rem;
  text-align: start;
}
```

| Case | Decision |
| --- | --- |
| URL locale conflicts with browser setting | Honor supported explicit URL |
| Unknown locale | Apply documented redirect or not-found behavior |
| User text inside RTL sentence | Isolate direction without changing line order |
| Translated text exceeds slot | Wrap or grow the component before truncation |
| Translators omit a placeholder | Fail message validation before deployment |

- [ ] Verify translator notes, ICU variable parity, locale coverage and explicit fallbacks in CI.
- [ ] Check Arabic plural categories, mixed-direction punctuation, long German labels, CJK line breaking and text zoom.
- [ ] Verify every locale URL and locale switch preserve stable resource identity.

Sources: [ICU formatting](https://unicode-org.github.io/icu/userguide/format_parse/messages/), [W3C bidirectional text](https://www.w3.org/International/articles/inline-bidi-markup/), [MDN Intl](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Intl).
