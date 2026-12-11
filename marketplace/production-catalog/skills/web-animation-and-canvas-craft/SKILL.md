---
name: web-animation-and-canvas-craft
description: Build or audit SVG, scroll-driven, Canvas, WebGL, or Three.js web visuals when interactive motion must stay readable, interruptible, performant, and optional.
---

# Web animation and canvas craft

1. Name the experience that motion supports, and design the static state first. Choose basic CSS for simple transitions, SVG for scalable paths and modest mark counts, Canvas 2D for dense raster updates, and WebGL or Three.js only when depth or workload merits the rendering cost.
2. For SVG drawing, normalize path length and animate an eligible stroke. For path morphing, confirm topology, command structure and anchor order, or use a library that explicitly normalizes paths. Crossfade if shapes cannot interpolate cleanly. Keep focus and interaction in the DOM when possible.
3. Use CSS scroll-driven timelines only as progressive enhancement. Scope the timeline to the correct scroll source, declare `animation-timeline` after the shorthand, and keep the baseline readable without support or motion. Do not hijack scroll, hide required content, or depend on scroll direction to communicate meaning.
4. Set budgets on target hardware before choosing resolution, counts or effects. Cap DPR and oversized buffers, batch draws and avoid allocations or GPU readbacks per frame. Before adding shaders, particles or post-processing, measure the actual fill rate, draw calls and overdraw. Do not assume a compositor or worker makes an effect free.
5. Use requestAnimationFrame only while visible and running. Pause offscreen with IntersectionObserver, when the document is hidden, and on reduced-motion change. Provide a static frame or user-started alternative. Limit work on constrained hardware; do not depend on a battery API.
6. Dispose geometry, textures, listeners and buffers on unmount. Plan for unavailable or lost WebGL context, interrupted transitions, changing DPR and resize. Keep an accessible DOM fallback for any essential control or information.

## Verify

- [ ] Compare unsupported, reduced-motion, no-WebGL, background-tab, and offscreen behavior. Confirm the experience still makes sense and persistent loops stop.
- [ ] Trace the visual and a concurrent input on target hardware. Record CPU and GPU frame costs, memory, DPR and tested viewport; do not promise smoothness based on desktop alone.
- [ ] Test rapid directional changes, resize, keyboard, touch, Context Lost and recovery. Check no resource grows after repeated mount and unmount.

See [canvas and scroll animation patterns](references/canvas-and-scroll-animations.md).
