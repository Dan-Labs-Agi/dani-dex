# OKLCH and theme tokens

Define paint roles in scopes and primitive stops at the root. This example uses hue 265 for an action ramp. Judge the rendered color on each target display before shipping the P3 values.

```css
@import "tailwindcss";

@theme {
  --spacing: 0.25rem;
  --text-display: clamp(2rem, 1.5rem + 2.5vw, 3.5rem);
}

@theme inline {
  --color-surface: var(--ui-surface);
  --color-ink: var(--ui-ink);
  --color-action: var(--ui-action);
  --color-on-action: var(--ui-on-action);
}

@layer base {
  :root {
    --blue-400: #8cafff;
    --blue-700: #1745ad;
    --ui-surface: #fff;
    --ui-ink: #171717;
    --ui-action: var(--blue-700);
    --ui-on-action: #fff;
    color-scheme: light;
  }
  @media (color-gamut: p3) {
    @supports (color: oklch(0.46 0.24 265)) {
      :root {
        --blue-400: oklch(0.77 0.15 265);
        --blue-700: oklch(0.46 0.24 265);
      }
    }
  }
  @media (prefers-color-scheme: dark) {
    :root:not([data-theme]) {
      --ui-surface: #16181e;
      --ui-ink: #f2f3f5;
      --ui-action: var(--blue-400);
      --ui-on-action: #10141d;
      color-scheme: dark;
    }
  }
  [data-theme="dark"] {
    --ui-surface: #16181e;
    --ui-ink: #f2f3f5;
    --ui-action: var(--blue-400);
    --ui-on-action: #10141d;
    color-scheme: dark;
  }
  [data-theme="light"] {
    --ui-surface: #fff;
    --ui-ink: #171717;
    --ui-action: var(--blue-700);
    --ui-on-action: #fff;
    color-scheme: light;
  }
  [data-theme="contrast"] {
    --ui-surface: #000;
    --ui-ink: #fff;
    --ui-action: #fff;
    --ui-on-action: #000;
    color-scheme: dark;
  }
  @media (forced-colors: active) {
    :focus-visible {
      outline: 2px solid Highlight;
      outline-offset: 2px;
    }
  }
}
```

| Layer | Example | Review |
| --- | --- | --- |
| Primitive | `--blue-700` | Ordered lightness, no clipped stops in target gamut |
| Semantic | `--ui-action`, `--ui-on-action` | Measured together in each theme and state |
| Component | `--button-bg` | Add only if consumers need a local override |
| Spacing | 4, 8, 12, 16, 24, 32, 48 px at default root | Prefer existing steps for adjacent gaps |
| Type | Body rem; headings bounded `clamp()` | Unitless line-height; no clipping at zoom |

- [ ] Record the theme, component, state, computed color pair, contrast, and result. Use an instrument that can evaluate the target gamut; distinguish P3 checks from the sRGB fallback.
- [ ] Compare keyboard focus on each surface and at scroll edges. Check Windows forced colors without global `forced-color-adjust: none`.
- [ ] Snapshot resolved tokens by theme in the consuming app. Flag new raw hex, RGB, OKLCH, or arbitrary spacing values outside the token source and documented exceptions.

Further reading: [CSS Color 4](https://www.w3.org/TR/css-color-4/), [Tailwind theme variables](https://tailwindcss.com/docs/theme), [Design Tokens Community Group format](https://www.designtokens.org/tr/2025.10/format/).
