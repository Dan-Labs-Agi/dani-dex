import { clamp } from "../../utils";

export interface AccountLightColors {
  core: string;
  ink: string;
  warm: string;
  night: string;
}

export interface AccountLightFrame {
  width: number;
  height: number;
  time: number;
  sway: number;
  glow: number;
}

export interface AccountLightPainter {
  density: number;
  paint: (pixels: Uint32Array, frame: AccountLightFrame) => void;
}

type Rgb = readonly [number, number, number];

const PANES = 9;
const LEVELS = 24;
const SHADES = 28;
const COLUMN_STEP = 3;
const ROW_STEP = 5.2;
const EDGE = 1.5;
const DOT_RADIUS = 2.9;
const DOT_SAMPLES = 4;
const FAINTEST = 0.035;
const RIM = 0.022;

function smooth(from: number, to: number, value: number): number {
  const position = clamp((value - from) / (to - from), 0, 1);
  return position * position * (3 - 2 * position);
}

function wave(angle: number): number {
  return 0.5 + 0.5 * Math.sin(angle);
}

function grain(x: number, y: number): number {
  const value = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
  return value - Math.floor(value);
}

function parseHex(color: string): Rgb {
  const value = Number.parseInt(color.slice(1), 16);
  return [(value >> 16) & 255, (value >> 8) & 255, value & 255];
}

function blend(from: Rgb, to: Rgb, amount: number): Rgb {
  return [
    from[0] + (to[0] - from[0]) * amount,
    from[1] + (to[1] - from[1]) * amount,
    from[2] + (to[2] - from[2]) * amount,
  ];
}

function shadeRamp(colors: AccountLightColors): Uint32Array {
  const core = parseHex(colors.core);
  const ink = parseHex(colors.ink);
  const warm = parseHex(colors.warm);
  const stops: readonly (readonly [number, Rgb])[] = [
    [0, warm],
    [0.1, blend(warm, core, 0.45)],
    [0.17, core],
    [0.3, core],
    [0.42, blend(core, ink, 0.55)],
    [0.58, ink],
    [1, parseHex(colors.night)],
  ];
  return Uint32Array.from({ length: SHADES }, (_, index) => {
    const position = index / (SHADES - 1);
    const next = stops.findIndex(([stop]) => stop >= position);
    const [endStop, end] = stops[next] ?? [1, core];
    const [startStop, start] = stops[next - 1] ?? [0, end];
    const span = endStop - startStop;
    const [red, green, blue] = blend(start, end, span > 0 ? (position - startStop) / span : 1);
    return Math.round(red) + Math.round(green) * 256 + Math.round(blue) * 65536;
  });
}

function dotCoverage(x: number, y: number, radius: number): number {
  let inside = 0;
  for (let row = 0; row < DOT_SAMPLES; row += 1) {
    for (let column = 0; column < DOT_SAMPLES; column += 1) {
      const distance = Math.hypot(x + (column + 0.5) / DOT_SAMPLES, y + (row + 0.5) / DOT_SAMPLES);
      if (distance <= radius) inside += 1;
    }
  }
  return inside / (DOT_SAMPLES * DOT_SAMPLES);
}

function dotStamps(cell: number, radius: number): Uint32Array {
  const stamps = new Uint32Array((LEVELS + 1) * cell * cell);
  for (let level = 1; level <= LEVELS; level += 1) {
    for (let y = 0; y < cell; y += 1) {
      for (let x = 0; x < cell; x += 1) {
        const coverage = dotCoverage(x - cell / 2, y - cell / 2, (radius * level) / LEVELS);
        stamps[(level * cell + y) * cell + x] = Math.round(coverage * 255) * 0x1000000;
      }
    }
  }
  return stamps;
}

function ribbonStrength(distance: number, tail: number): number {
  if (distance < 0) {
    const rim = distance / RIM;
    return rim < -2.4 ? 0 : Math.exp(-rim * rim * 0.9) * 0.95;
  }
  const depth = distance / tail;
  if (depth > 3.2) return 0;
  return Math.exp(-depth * 1.3) * (1 + 0.22 * Math.min(1, depth * 2) * Math.sin(depth * 7.5 + 1.2));
}

function ribbonShade(distance: number, tail: number): number {
  if (distance < 0) return Math.max(0, 0.17 * (1 + distance / RIM));
  return Math.min(1, 0.17 + Math.min(0.16, distance * 4) + (distance / tail) * 0.36);
}

export function createAccountLight(colors: AccountLightColors, density: number): AccountLightPainter {
  const shades = shadeRamp(colors);
  const half = Math.max(2, Math.round(COLUMN_STEP * density));
  const radius = (half * DOT_RADIUS) / COLUMN_STEP;
  const cell = 2 * Math.ceil(radius + 1);
  const stamps = dotStamps(cell, radius);
  const line = Math.round(ROW_STEP * density);
  const inset = Math.round(EDGE * density);

  function stamp(
    pixels: Uint32Array,
    frame: AccountLightFrame,
    centerX: number,
    centerY: number,
    level: number,
    shade: number,
    paneStart: number,
    paneEnd: number,
  ): void {
    const left = centerX - cell / 2;
    const top = centerY - cell / 2;
    const color = shades[shade] ?? 0;
    const reach = Math.ceil((radius * level) / LEVELS);
    const near = cell / 2 - reach;
    const far = cell / 2 + reach;
    const firstX = Math.max(near, paneStart - left);
    const lastX = Math.min(far, paneEnd - left);
    const lastY = Math.min(far, frame.height - top);
    for (let y = Math.max(near, -top); y < lastY; y += 1) {
      for (let x = firstX; x < lastX; x += 1) {
        const alpha = stamps[(level * cell + y) * cell + x] ?? 0;
        const target = (top + y) * frame.width + left + x;
        if (alpha > 0 && alpha + color > (pixels[target] ?? 0)) pixels[target] = alpha + color;
      }
    }
  }

  function paintPane(pixels: Uint32Array, frame: AccountLightFrame, pane: number): void {
    const { time, sway, height } = frame;
    const start = Math.round((pane * frame.width) / PANES);
    const end = Math.round(((pane + 1) * frame.width) / PANES) - Math.round(density);
    const span = end - start;
    const columns = 2 * (Math.ceil(span / half / 2) + 1);
    const rows = Math.ceil(height / line) + 1;
    const lens = 1.9 + 0.9 * Math.sin(pane * 2.4 + 1);
    const lift = 0.11 * Math.sin(pane * 1.9 + time * 0.09);
    for (let column = 0; column < columns; column += 1) {
      const x = column * half + inset;
      const across = x / span - 0.5;
      if (across > 0.53) break;
      const place = (pane + 0.5 + lens * (across + 1.2 * across ** 3) + sway * 0.8) / PANES;
      const bend = lift + 0.16 * across * across + 0.1 * across * Math.sin(pane * 2.9);
      const middle =
        0.5 + 0.25 * Math.sin(place * 3.6 + time * 0.12) + 0.08 * Math.sin(place * 9.1 - time * 0.19) + bend;
      const thickness =
        0.17 + 0.12 * Math.sin(place * 4.7 - time * 0.14 + 1) + 0.04 * Math.sin(place * 11.3 + time * 0.2);
      const upper = middle - thickness;
      const lower = middle + thickness * 0.9;
      const thread = 0.42 - 0.34 * Math.sin(place * 2.9 + time * 0.1 + 0.5) - bend;
      const upperPower = 0.1 + 0.9 * smooth(0.1, 0.75, wave(place * 5.2 - time * 0.13 + 0.6));
      const lowerPower = 0.04 + 0.96 * smooth(0.25, 0.85, wave(place * 6.6 + time * 0.12 + 3.4));
      const threadPower = 0.8 * smooth(0.4, 0.95, wave(place * 4.1 + time * 0.09 + 1.2));
      const upperTail = 0.09 + 0.3 * wave(place * 3.7 + time * 0.15);
      const lowerTail = 0.06 + 0.16 * wave(place * 7.9 - time * 0.1);
      const threadTail = 0.03 + 0.1 * lowerPower;
      for (let row = column % 2; row < rows; row += 2) {
        const y = row * line + inset;
        const down = y / height;
        const upperLight = ribbonStrength(down - upper, upperTail) * upperPower;
        const lowerLight = ribbonStrength(lower - down, lowerTail) * lowerPower;
        const threadLight = ribbonStrength(down - thread, threadTail) * threadPower;
        const brightest = Math.max(upperLight, lowerLight, threadLight);
        const others = upperLight + lowerLight + threadLight - brightest;
        const strength = Math.min(1, brightest * (1 + 0.25 * frame.glow) + 0.35 * others);
        if (strength < FAINTEST) continue;
        const shade =
          brightest === upperLight
            ? ribbonShade(down - upper, upperTail)
            : brightest === lowerLight
              ? ribbonShade(lower - down, lowerTail)
              : ribbonShade(down - thread, threadTail);
        const size = strength ** 0.56 * (0.93 + 0.12 * grain(column * 3 + pane * 91, row));
        const level = Math.min(LEVELS, Math.round(LEVELS * size));
        if (level > 0) stamp(pixels, frame, start + x, y, level, Math.round(shade * (SHADES - 1)), start, end);
      }
    }
  }

  return {
    density,
    paint(pixels, frame) {
      pixels.fill(0);
      for (let pane = 0; pane < PANES; pane += 1) paintPane(pixels, frame, pane);
    },
  };
}
