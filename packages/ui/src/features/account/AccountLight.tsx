import { createEffect, createMemo, createSignal, onSettled } from "solid-js";
import { useAmbientMotion } from "../../ambient-motion";
import { documentColorScheme } from "../../document-color-scheme";
import { documentStillFaces } from "../../document-rendering";
import { observeOnScreen } from "../../on-screen";
import { prefersReducedMotion, REDUCED_MOTION_QUERY } from "../../utils";
import { type AccountLightPainter, createAccountLight } from "./account-light";

const FRAME_MS = 48;
const LONGEST_FRAME_MS = 96;
const MAX_DENSITY = 2;
const WIDEST_FINE_DOTS = 1_440;

let lightClock = 41;

function readPainter(canvas: HTMLCanvasElement, context: CanvasRenderingContext2D, density: number) {
  const style = getComputedStyle(canvas);
  const color = (token: string): string => {
    context.fillStyle = style.getPropertyValue(token);
    return String(context.fillStyle);
  };
  return createAccountLight(
    {
      core: color("--dani-text-primary"),
      ink: color("--dani-signin-light-ink"),
      warm: color("--dani-signin-light-warm"),
      night: color("--dani-signin-light-night"),
    },
    density,
  );
}

export function AccountLight(props: { beat?: string | undefined }) {
  const ambientMotion = useAmbientMotion();
  const [onScreen, setOnScreen] = createSignal(false);
  const [reducedMotion, setReducedMotion] = createSignal(prefersReducedMotion());
  const moving = createMemo(() => ambientMotion() && onScreen() && !reducedMotion() && !documentStillFaces());
  const motion = { sway: 0, swayTarget: 0, glow: 0 };
  let canvas: HTMLCanvasElement | undefined;
  let painter: AccountLightPainter | undefined;
  let picture: ImageData | undefined;

  function draw(): void {
    const context = canvas?.getContext("2d");
    if (!canvas || !context) return;
    const density = Math.min(window.devicePixelRatio || 1, MAX_DENSITY);
    const width = Math.round(canvas.clientWidth * density);
    const height = Math.round(canvas.clientHeight * density);
    if (width === 0 || height === 0) return;
    if (picture?.width !== width || picture.height !== height) {
      canvas.width = width;
      canvas.height = height;
      picture = context.createImageData(width, height);
    }
    const dotDensity = density * Math.max(1, canvas.clientWidth / WIDEST_FINE_DOTS);
    if (painter?.density !== dotDensity) painter = readPainter(canvas, context, dotDensity);
    painter.paint(new Uint32Array(picture.data.buffer), {
      width,
      height,
      time: lightClock,
      sway: motion.sway,
      glow: motion.glow,
    });
    context.putImageData(picture, 0, 0);
  }

  function advance(seconds: number): void {
    lightClock += seconds;
    motion.sway += (motion.swayTarget - motion.sway) * (1 - Math.exp(-seconds / 0.14)) * 0.35;
    motion.glow *= Math.exp(-seconds / 0.5);
  }

  onSettled(() => {
    if (!canvas) return;
    const resize = new ResizeObserver(draw);
    resize.observe(canvas);
    const leaveScreen = observeOnScreen(canvas, setOnScreen);
    const preference = window.matchMedia(REDUCED_MOTION_QUERY);
    const readPreference = () => setReducedMotion(preference.matches);
    const follow = (event: PointerEvent) => {
      motion.swayTarget = (event.clientX / window.innerWidth - 0.5) * 0.5;
    };
    preference.addEventListener("change", readPreference);
    window.addEventListener("pointermove", follow, { passive: true });
    return () => {
      resize.disconnect();
      leaveScreen();
      preference.removeEventListener("change", readPreference);
      window.removeEventListener("pointermove", follow);
    };
  });

  createEffect(documentColorScheme, () => {
    painter = undefined;
    draw();
  });

  createEffect(
    () => ({ beat: props.beat, moving: moving() }),
    (current, previous) => {
      if (current.moving && previous && previous.beat !== current.beat) motion.glow = 1;
    },
  );

  createEffect(moving, (running) => {
    if (!running) return;
    let last = performance.now();
    let frame = requestAnimationFrame(function next(now) {
      frame = requestAnimationFrame(next);
      if (now - last < FRAME_MS) return;
      advance(Math.min(now - last, LONGEST_FRAME_MS) / 1_000);
      last = now;
      draw();
    });
    return () => cancelAnimationFrame(frame);
  });

  return (
    <div class="account-stage-light" aria-hidden="true">
      <canvas ref={canvas} />
    </div>
  );
}
