/**
 * The bounded replay that carries a thread's earlier messages into a new provider session.
 *
 * A new session starts empty: the ACP client calls session/new with no history, so after a provider restart, a model
 * switch or a lost session the model answered with nothing behind it while the thread on screen still showed the
 * whole conversation. This builds the smallest honest bridge: the last N messages, within a character budget, with
 * tool results and attachments left out and a plain label so the model reads it as earlier conversation rather than
 * as a new question.
 *
 * Everything here fails open. A preamble that cannot be built is no preamble at all, and the session opens exactly
 * the way it opened before this existed.
 */
export interface PreambleMessage {
  role: "user" | "assistant";
  text: string;
}

export interface PreambleOptions {
  /** How many earlier messages may ride along. */
  limit: number;
  /** Hard character budget for the whole preamble. */
  budgetChars: number;
  /** A standing goal, when the thread has one. Included first and counted against the budget. */
  goal?: string | null;
}

/** Roughly a thousand tokens of earlier conversation at four characters a token. */
export const SESSION_PREAMBLE_BUDGET_CHARS = 4_000;

/** The tail of a conversation a new session may see. */
export const SESSION_PREAMBLE_LIMIT = 12;

const HEADER = "Earlier conversation in this thread, carried into a new session. It is context, not a new request.";

/** Markers that mean a message is a tool result or an attachment rather than something a person or agent said. */
const NOT_CONVERSATION = /^\[(?:tool|attachment|image|document|voice note)\b|^<(?:tool_result|attachment)\b/iu;

/** Item types that are not a person or an agent speaking. */
const NOT_CONVERSATION_ITEM = /^(?:tool|command|file|attachment|image|diff|patch)/iu;

/** Where a failed or empty preamble is reported. The caller decides how loudly. */
export type PreambleReport = (message: string, cause?: unknown) => void;

export function buildSessionPreamble(
  messages: readonly PreambleMessage[],
  options: PreambleOptions,
): string | null {
  if (options.limit <= 0 || options.budgetChars <= 0) return null;
  const usable = messages.filter(
    (message) => (message.role === "user" || message.role === "assistant") && !NOT_CONVERSATION.test(message.text.trim()),
  );
  if (!usable.length && !options.goal) return null;

  const lines: string[] = [];
  let used = HEADER.length;
  const goal = options.goal?.trim();
  if (goal) {
    const goalLine = `Standing goal: ${goal}`;
    lines.push(goalLine);
    used += goalLine.length;
  }

  const kept: string[] = [];
  for (let index = usable.length - 1; index >= 0 && kept.length < options.limit; index -= 1) {
    const message = usable[index];
    if (!message) continue;
    const line = `${message.role === "user" ? "User" : "Agent"}: ${message.text.trim()}`;
    if (used + line.length > options.budgetChars) break;
    kept.push(line);
    used += line.length;
  }
  if (!kept.length && !goal) return null;
  kept.reverse();
  return [HEADER, ...lines, ...kept].join("\n\n");
}

/**
 * The builder with the fail-open rule around it: a throw, an empty result or a malformed history is reported and
 * becomes no preamble, so the session opens exactly as it does today.
 */
export function sessionPreambleOrNothing(
  messages: readonly PreambleMessage[],
  options: PreambleOptions,
  report: PreambleReport,
): string | null {
  try {
    const built = buildSessionPreamble(messages, options);
    if (built === null && messages.length > 0)
      report("A thread's earlier conversation produced no preamble. The new session opens without one.");
    return built;
  } catch (error) {
    report("A thread's earlier conversation could not be carried into a new session.", error);
    return null;
  }
}

/** The message shape this module reads history from, so it does not depend on the conversation store. */
export interface ConversationLike {
  author: string;
  text: string;
  itemType?: string | undefined;
  attachments?: readonly unknown[] | undefined;
  voiceRecording?: unknown;
}

/** Turns stored conversation messages into the few that may ride along: people and agents talking, nothing else. */
export function preambleHistory(messages: readonly ConversationLike[]): PreambleMessage[] {
  const history: PreambleMessage[] = [];
  for (const message of messages) {
    if (message.author === "system") continue;
    if (message.itemType !== undefined && NOT_CONVERSATION_ITEM.test(message.itemType)) continue;
    if ((message.attachments?.length ?? 0) > 0 || message.voiceRecording !== undefined) continue;
    const text = message.text.trim();
    if (text.length === 0) continue;
    history.push({ role: message.author === "user" ? "user" : "assistant", text });
  }
  return history;
}

/**
 * Puts the preamble in front of the first prompt of a new session. With no preamble the prompt is returned as it
 * was, by identity, so the caller sends exactly what it sent before this existed.
 */
export function promptWithPreamble<B extends { type: string; text?: string }>(
  preamble: string | null,
  prompt: readonly B[],
): readonly B[] {
  if (preamble === null) return prompt;
  return [{ type: "text", text: preamble } as unknown as B, ...prompt];
}

/** The slice of the conversation runtime this module needs, so it depends on no agent internals. */
export interface ThreadHistory {
  ensureSnapshot(agentId: string, threadId: string | null): { messages: readonly ConversationLike[] };
}

/**
 * The one call the turn layer makes. Reads the thread's messages through the conversation runtime, builds the block
 * and reports anything that goes wrong instead of throwing at a turn that is otherwise fine. Returns the params to
 * spread, or an empty object, so a session with no preamble is built exactly as it was before this existed.
 */
export function sessionPreambleParam(
  agent: { id: string },
  conversation: ThreadHistory,
  threadId: string,
  report: PreambleReport,
): { sessionPreamble?: string } {
  try {
    const history = preambleHistory(conversation.ensureSnapshot(agent.id, threadId).messages);
    const built = sessionPreambleOrNothing(
      history,
      { limit: SESSION_PREAMBLE_LIMIT, budgetChars: SESSION_PREAMBLE_BUDGET_CHARS },
      report,
    );
    return built === null ? {} : { sessionPreamble: built };
  } catch (error) {
    report("A thread's earlier conversation could not be read for a new session.", error);
    return {};
  }
}
