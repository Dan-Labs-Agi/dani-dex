# Canvas and scroll animations

Place the animation on a decorative element, not on text required for the task. The static style does not depend on timeline support.

```css
@supports (animation-timeline: view()) {
  @media (prefers-reduced-motion: no-preference) {
    .milestone-ornament {
      animation: enter-progress linear both;
      animation-timeline: view();
      animation-range: entry 0% cover 35%;
    }
  }
}
@keyframes enter-progress {
  from { transform: translateY(12px); opacity: 0.6; }
  to { transform: translateY(0); opacity: 1; }
}
```

Use one lifecycle owner for the animation. Pair the returned cleanup with GPU resource disposal where needed. A target ratio is a budget, not a contract.

```ts
function startScene(canvas: HTMLCanvasElement, draw: (now: number) => void) {
  const motion = matchMedia("(prefers-reduced-motion: reduce)");
  let onScreen = false;
  let frame: number | undefined;

  function sync() {
    if (onScreen && !document.hidden && !motion.matches) {
      frame ??= requestAnimationFrame(tick);
    } else if (frame !== undefined) {
      cancelAnimationFrame(frame);
      frame = undefined;
    }
  }

  function tick(now: number) {
    frame = undefined;
    draw(now);
    sync();
  }

  const observer = new IntersectionObserver(([entry]) => {
    onScreen = entry?.isIntersecting ?? false;
    sync();
  });
  observer.observe(canvas);
  document.addEventListener("visibilitychange", sync);
  motion.addEventListener("change", sync);

  return () => {
    observer.disconnect();
    document.removeEventListener("visibilitychange", sync);
    motion.removeEventListener("change", sync);
    if (frame !== undefined) cancelAnimationFrame(frame);
  };
}
```

Draw a static or idle frame before scheduling animation. Reset the last simulation timestamp when the loop resumes or bound the delta so that tab switching cannot cause a large jump. Observe rendered size outside the frame loop, size the backing store to the CSS size times a measured capped DPR, and update view or projection coordinates after resizing.

| Need | Start with | Limit to measure |
| --- | --- | --- |
| SVG line reveal | `pathLength="1"` with normalized dash values | Paint cost and visual fidelity |
| Decorative reveal | CSS view timeline with static fallback | Frame time during real scroll |
| Dense 2D points | Canvas 2D with fixed allocations | Pixels, visible marks and CPU |
| 3D motion | WebGL / Three.js with one small scene | Draw calls, textures, GPU time and context loss |

- [ ] At 60 Hz the entire frame has about 16.7 ms. Leave room for the rest of the UI and reduce quality before introducing interaction lag.
- [ ] Confirm toggling reduced motion stops scheduled frames and still shows a static state. Check scroll containers nested within other scroll containers.

Sources: [Chrome scroll-driven animations](https://developer.chrome.com/docs/css-ui/scroll-driven-animations), [Bramus's scroll animation demos](https://scroll-driven-animations.style/), [Three.js disposal guide](https://threejs.org/manual/en/how-to-dispose-of-objects.html), [Emil Kowalski's animation vocabulary](https://animations.dev/vocabulary).
