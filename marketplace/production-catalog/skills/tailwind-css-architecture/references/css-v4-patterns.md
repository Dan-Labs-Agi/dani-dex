# CSS v4 patterns

Semantics come from the DOM. The named container sets layout scope and its descendant picks a layout without tracking viewport width in JavaScript.

```tsx
<aside className="@container/card min-w-0">
  <article className="grid gap-4 ps-4 pe-6 text-start @md/card:grid-cols-[minmax(0,1fr)_auto]">
    <div className="min-w-0 break-words">{title}</div>
    <Button size="sm" intent="neutral">View</Button>
  </article>
</aside>
```

```css
@import "tailwindcss";

@theme {
  --text-page-title: clamp(1.75rem, 1.25rem + 2vw, 3rem);
}

@layer components {
  .comparison-row {
    display: grid;
    grid-column: 1 / -1;
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }
  @supports (grid-template-columns: subgrid) {
    .comparison-row {
      grid-template-columns: subgrid;
    }
  }
}
```

Place comparison rows as direct children of the grid with the three tracks they must share. Use native table markup instead if the content is tabular and needs row and column headers.

```ts
import { cva } from "class-variance-authority";

const button = cva("inline-flex items-center justify-center rounded-md font-medium", {
  variants: {
    intent: {
      primary: "bg-action text-on-action",
      neutral: "border border-line bg-surface text-ink",
    },
    size: { sm: "min-h-9 px-3", md: "min-h-11 px-4" },
  },
  defaultVariants: { intent: "neutral", size: "md" },
});
```

| Need | Use | Avoid |
| --- | --- | --- |
| Theme override | Semantic `@theme inline` alias | Scoped `@theme` or raw palette utilities |
| Embedded layout | Named container variant | JavaScript width listeners |
| Shared tracks | Subgrid with fallback | Fixed nested widths |
| Shared behavior and style | Component with finite variants | Repeating whole class strings |
| External workspace templates | Explicit Tailwind `@source` if needed | Runtime interpolation or blanket safelists |

- [ ] Test document `dir="rtl"` and a local opposite-direction subtree.
- [ ] Check the generated styles in a production build. Verify default, compound, disabled and loading cases of each recipe that uses them.
- [ ] Confirm code order and focus order match visual order; do not use grid placement to fix a wrong reading order.

Further reading: [Tailwind responsive design](https://tailwindcss.com/docs/responsive-design), [MDN Subgrid](https://developer.mozilla.org/en-US/docs/Web/CSS/CSS_grid_layout/Subgrid), [CVA repository](https://github.com/joe-bell/cva).
