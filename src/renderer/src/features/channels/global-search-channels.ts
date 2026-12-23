import { coordinatorText } from "@dani-dex/contracts/coordinator-text";
import type { ChannelMessage, ChannelSummary } from "@dani-dex/contracts/ipc";
import type { GlobalSearchChannel } from "@dani-dex/ui/components/GlobalSearch";

export function globalSearchChannels(
  channels: ChannelSummary[],
  localize: (text: string) => string,
  messages: ReadonlyMap<string, readonly ChannelMessage[]> = new Map(),
): GlobalSearchChannel[] {
  return channels
    .filter((channel) => !channel.archived)
    .map((channel) => ({
      id: channel.id,
      name: channel.name,
      detail: channel.lastMessage
        ? `${channel.lastMessage.authorName}: ${coordinatorText(channel.lastMessage.author, channel.lastMessage.text, localize)}`
        : undefined,
      messages: messages
        .get(channel.id)
        ?.filter((entry) => (entry.message.itemType ?? "final_answer") === "final_answer")
        .map((entry) => coordinatorText(entry.author, entry.message.text, localize).replace(/\s+/g, " ").trim())
        .reverse(),
    }));
}
