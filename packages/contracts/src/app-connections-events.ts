import { isComposioSlug } from "./composio-apps";
import type { ConversationMessage } from "./ipc-conversation-messages";

export const APP_CONNECTIONS_ITEM_TYPE_PREFIX = "app-connections:";
export const APP_CONNECTIONS_LIMIT = 20;

export function appConnectionsItemType(slugs: readonly string[]): string {
  if (slugs.length === 0 || slugs.length > APP_CONNECTIONS_LIMIT || !slugs.every(isComposioSlug))
    throw new Error("Valid app ids are required.");
  return `${APP_CONNECTIONS_ITEM_TYPE_PREFIX}${slugs.join(",")}`;
}

export function appConnectionsEvent(message: ConversationMessage): { slugs: string[] } | null {
  if (message.author !== "system" || message.source !== "system" || message.status !== "completed") return null;
  if (!message.itemType?.startsWith(APP_CONNECTIONS_ITEM_TYPE_PREFIX)) return null;
  const slugs = message.itemType.slice(APP_CONNECTIONS_ITEM_TYPE_PREFIX.length).split(",");
  return slugs.length <= APP_CONNECTIONS_LIMIT && slugs.every(isComposioSlug) ? { slugs } : null;
}
