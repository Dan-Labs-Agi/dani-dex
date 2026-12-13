# Motion budgets and craft

| Role | Starting duration | Rule |
| --- | --- | --- |
| Press or hover | 80–120 ms | Respond immediately; never delay the action |
| Small panel entry | 160–220 ms | Decelerate into the resting position |
| Small panel exit | 100–160 ms | Do not postpone focus restoration |
| Reorder | 160–240 ms | Reuse stable keys; skip displaced motion in reduced mode |

```css
.pressable {
  transition: transform 100ms ease-out;
}
.pressable:active:not(:disabled) {
  transform: scale(0.98);
}
.pressable:focus-visible {
  outline: 2px solid var(--focus-ring);
  outline-offset: 3px;
}
@media (prefers-reduced-motion: reduce) {
  .pressable {
    transition: none;
  }
  .pressable:active:not(:disabled) {
    transform: none;
  }
}
```

Keep an independent pressed color or border cue. For a FLIP reorder, capture the first rectangle immediately before the commit and the last rectangle after the commit but before paint. Take all measurements before starting animations. Use a dedicated wrapper so the transform does not overwrite a hover effect.

```ts
function moveFrom(node: HTMLElement, first: DOMRect, last: DOMRect, reduced: boolean) {
  const x = first.left - last.left;
  const y = first.top - last.top;
  if (reduced || (x === 0 && y === 0)) return;

  return node.animate(
    [{ transform: `translate(${x}px, ${y}px)` }, { transform: "none" }],
    { duration: 180, easing: "cubic-bezier(0.2, 0.8, 0.2, 1)" },
  );
}
```

Do not run this pattern across scroll spaces without normalizing coordinates. Track active animations by element and cancel them on removal or reduced-motion change. For interrupted reorders, capture the displayed rectangle, cancel the prior animation, then measure the new final layout.

- [ ] Inspect paint and layer cost with the browser's performance tools. Avoid persistent blanket `will-change` declarations.
- [ ] Check baseline focus and contrast with motion completely removed. Test long labels, mixed-height rows, and the largest supported zoom.
- [ ] Check that a spring settles before the next likely interaction and does not overshoot a clipped or safety-critical control.

Further reading: [web.dev animation guide](https://web.dev/articles/animations-guide), [MDN reduced motion](https://developer.mozilla.org/en-US/docs/Web/CSS/@media/prefers-reduced-motion), [MDN Web Animations API](https://developer.mozilla.org/en-US/docs/Web/API/Web_Animations_API).
