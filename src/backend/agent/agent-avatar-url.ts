import { isAvatarMimeType } from "@dani-dex/contracts/avatar-images";
import type { AvatarImageInput } from "@dani-dex/contracts/ipc";
import { isUuidV4 } from "@dani-dex/contracts/validation";

export function agentAvatarUrl(agentId: string, version: string, mimeType: string): string {
  const url = new URL(`openbot-avatar://agent/${encodeURIComponent(agentId)}`);
  url.searchParams.set("v", version);
  url.searchParams.set("type", mimeType);
  return url.toString();
}

export function parseAgentAvatarUrl(
  value: string,
  expectedAgentId: string,
): { version: string; mimeType: AvatarImageInput["mimeType"] } | null {
  try {
    const url = new URL(value);
    const agentId = decodeURIComponent(url.pathname.split("/").filter(Boolean)[0] ?? "");
    const version = url.searchParams.get("v") ?? "";
    const mimeType = url.searchParams.get("type") ?? "";
    if (
      url.protocol !== "openbot-avatar:" ||
      url.hostname !== "agent" ||
      agentId !== expectedAgentId ||
      !isUuidV4(version) ||
      !isAvatarMimeType(mimeType)
    ) {
      return null;
    }
    return { version, mimeType };
  } catch {
    return null;
  }
}
