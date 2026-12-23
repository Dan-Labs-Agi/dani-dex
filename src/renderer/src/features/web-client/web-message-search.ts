import { CONVERSATION_FILE_SEARCH_CAPABILITY } from "@dani-dex/contracts/team-protocol/conversation-file-search-v1";
import { THREAD_MESSAGE_SEARCH_CAPABILITY } from "@dani-dex/contracts/team-protocol/thread-message-search-v1";
import type { ComposerThreadMessageMatch } from "@dani-dex/ui/data";
import { collectThreadMessageMatches, formatMessageTime, toAgentMessage } from "../../app-message-projection";
import type { WebWorkspace } from "./web-client-context";

export function createWebMessageSearch(workspace: Pick<WebWorkspace, "runtime" | "state">) {
  const searchHitThreads = new Map<string, string>();
  const searchHitKey = (agentId: string, messageId: string) => `${agentId}\n${messageId}`;
  const threadForMessage = (agentId: string, messageId: string) =>
    searchHitThreads.get(searchHitKey(agentId, messageId));
  async function searchAllMessages(query: string, cursor?: string) {
    if (workspace.state.status !== "online") return { results: [], nextCursor: null };
    const page = await workspace.runtime.search(undefined, query, cursor, true);
    if (cursor === undefined) searchHitThreads.clear();
    for (const result of page.results) {
      if (result.taskId) searchHitThreads.set(searchHitKey(result.agentId, result.message.id), result.taskId);
    }
    return {
      results: page.results.map((result) => ({
        agentId: result.agentId,
        message: toAgentMessage(result.message, result.agentId),
      })),
      total: page.total,
      nextCursor: page.nextCursor,
    };
  }
  async function searchAllFiles(query: string, cursor?: string) {
    const searchFiles = workspace.runtime.searchFiles;
    if (workspace.state.status !== "online" || !searchFiles) return { results: [], nextCursor: null };
    const page = await searchFiles(query, cursor);
    return {
      results: page.results.map((result) => ({
        id: result.attachment.id,
        name: result.attachment.name,
        agentId: result.agentId,
        messageId: result.messageId,
        time: formatMessageTime(result.createdAt),
      })),
      nextCursor: page.nextCursor,
    };
  }
  function fileSearch() {
    return workspace.state.capabilities.includes(CONVERSATION_FILE_SEARCH_CAPABILITY) ? searchAllFiles : undefined;
  }
  function searchAgentThreadMessages(query: string): Promise<ComposerThreadMessageMatch[]> {
    const id = workspace.state.selectedId;
    if (!id || workspace.state.status !== "online") return Promise.resolve([]);
    return collectThreadMessageMatches((cursor) => workspace.runtime.search(id, query, cursor, true));
  }
  function threadSearch() {
    return workspace.state.capabilities.includes(THREAD_MESSAGE_SEARCH_CAPABILITY)
      ? searchAgentThreadMessages
      : undefined;
  }
  return { searchAllMessages, fileSearch, threadSearch, threadForMessage };
}
