import { avatarHeadColor } from "@dani-dex/brand/bloub-avatar";
import type { AvatarColor, AvatarHue } from "@dani-dex/contracts/ipc";

export function hexHue(color: string): number | null {
  const match = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(color);
  if (!match) return null;
  const [r = 0, g = 0, b = 0] = [match[1], match[2], match[3]].map((part) => Number.parseInt(part ?? "0", 16) / 255);
  const max = Math.max(r, g, b);
  const delta = max - Math.min(r, g, b);
  if (delta < 0.04) return null;
  let hue = 0;
  if (max === r) hue = ((g - b) / delta) % 6;
  else if (max === g) hue = (b - r) / delta + 2;
  else hue = (r - g) / delta + 4;
  return (hue * 60 + 360) % 360;
}

/** The one colour of an agent. Desktop and phone both take it from avatarHeadColor, so they cannot differ. */
export function agentTargetHue(seed: string, hue: AvatarHue | null, color: AvatarColor | null): number | null {
  return hexHue(avatarHeadColor(seed, hue, color));
}
