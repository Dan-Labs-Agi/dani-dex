/**
 * The Slack identity of one Dani Dex agent. The app owns it, and the relay reads one row per agent.
 * The bot is named exactly like the agent in the app. It holds ids and vault entry names only, never a token.
 */

/** Avatar hues a bot may use. 245, 280 and 320 are not here: purple and the crown belong to the Chief of Staff. */
export const SLACK_BOT_AVATAR_HUES = [0, 30, 55, 100, 150, 185, 215] as const;
export type SlackBotAvatarHue = (typeof SLACK_BOT_AVATAR_HUES)[number];

export const SLACK_BOT_STATES = ["off", "pending", "connected"] as const;
export type SlackBotState = (typeof SLACK_BOT_STATES)[number];

/** Which Dani route the bot answers through. "one" is the local sources, "two" the keyed cloud route. */
export const SLACK_BOT_ROUTES = ["one", "two"] as const;
export type SlackBotRoute = (typeof SLACK_BOT_ROUTES)[number];

export const SLACK_BOT_NAME_LIMIT = 35;
const BOT_KEY = /^[a-z][a-z0-9-]{1,30}$/u;
const TOKEN_LIKE = /(xox[abprs]-|xapp-|sk-[A-Za-z0-9]{10,})/u;

export interface AgentSlackIdentity {
  agentId: string;
  /** Lowercase slug. The relay uses it as the agent key and as the first part of every session key. */
  key: string;
  /** The agent's name in the app, unchanged. This is the Slack display name. */
  name: string;
  title: string;
  avatarHue: SlackBotAvatarHue;
  route: SlackBotRoute;
  state: SlackBotState;
  appId: string | null;
  botUserId: string | null;
  /** Names of the vault entries that hold the bot and app tokens. Never the tokens. */
  vault: { bot: string; app: string };
}

export interface AgentSlackSource {
  id: string;
  name: string;
  title?: string;
  avatarHue?: number;
}

/** The Slack display name is the agent's name in the app. It is never renamed, only checked. */
export function slackBotName(name: string): string {
  const trimmed = name.trim().replace(/\s+/gu, " ");
  if (!trimmed) throw new Error("The agent needs a name before it can join Slack.");
  if (trimmed.length > SLACK_BOT_NAME_LIMIT) {
    throw new Error(`Slack names are at most ${SLACK_BOT_NAME_LIMIT} characters. Shorten the agent's name first.`);
  }
  return trimmed;
}

/** A stable slug from the name. When two agents share a slug, the tail of the agent id keeps it unique. */
export function slackBotKey(source: AgentSlackSource, taken: readonly string[] = []): string {
  const base = slackBotName(source.name)
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/gu, "-")
    .replace(/^-+|-+$/gu, "")
    .slice(0, 24);
  const stem = /^[a-z]/u.test(base) ? base : `bot-${base}`.replace(/-+$/u, "");
  const tail =
    source.id
      .toLowerCase()
      .replace(/[^a-z0-9]/gu, "")
      .slice(-5) || "x";
  const plain = stem.length >= 2 ? stem : `bot-${tail}`;
  return taken.includes(plain) ? `${plain.slice(0, 24)}-${tail}` : plain;
}

export function slackBotAvatarHue(hue: number | undefined): SlackBotAvatarHue {
  if (hue === undefined) return SLACK_BOT_AVATAR_HUES[0];
  let nearest: SlackBotAvatarHue = SLACK_BOT_AVATAR_HUES[0];
  let best = Number.POSITIVE_INFINITY;
  for (const candidate of SLACK_BOT_AVATAR_HUES) {
    const apart = Math.abs((((hue - candidate) % 360) + 360) % 360);
    const distance = Math.min(apart, 360 - apart);
    if (distance < best) {
      best = distance;
      nearest = candidate;
    }
  }
  return nearest;
}

export function slackVaultNames(key: string): { bot: string; app: string } {
  const upper = key.toUpperCase().replace(/-/gu, "_");
  return { bot: `SLACK_${upper}_BOT_TOKEN`, app: `SLACK_${upper}_APP_TOKEN` };
}

export function agentSlackIdentity(
  source: AgentSlackSource,
  options: { route?: SlackBotRoute; takenKeys?: readonly string[]; previous?: Partial<AgentSlackIdentity> } = {},
): AgentSlackIdentity {
  const key = options.previous?.key ?? slackBotKey(source, options.takenKeys);
  return {
    agentId: source.id,
    key,
    name: slackBotName(source.name),
    title: (source.title ?? "").trim().slice(0, 139),
    avatarHue: slackBotAvatarHue(source.avatarHue),
    route: options.route ?? options.previous?.route ?? "one",
    state: options.previous?.state ?? "off",
    appId: options.previous?.appId ?? null,
    botUserId: options.previous?.botUserId ?? null,
    vault: slackVaultNames(key),
  };
}

/** Problems that would stop the relay from using the row. An empty list means the row is fine. */
export function slackIdentityProblems(row: AgentSlackIdentity, others: readonly AgentSlackIdentity[] = []): string[] {
  const problems: string[] = [];
  if (!BOT_KEY.test(row.key)) problems.push("key must be lowercase letters, digits and dashes");
  if (!row.name.trim() || row.name.length > SLACK_BOT_NAME_LIMIT) problems.push("name must be 1 to 35 characters");
  if (row.appId !== null && !/^A[A-Z0-9]{8,}$/u.test(row.appId)) problems.push("app id looks wrong");
  if (row.botUserId !== null && !/^U[A-Z0-9]{8,}$/u.test(row.botUserId)) problems.push("bot user id looks wrong");
  if (TOKEN_LIKE.test(JSON.stringify(row))) problems.push("a row must not contain a token");
  for (const other of others) {
    if (other.agentId === row.agentId) continue;
    if (other.key === row.key) problems.push("another agent already uses this key");
    if (other.name.toLowerCase() === row.name.toLowerCase()) problems.push("another agent already has this name");
  }
  return problems;
}

/** The session key for one Slack conversation. Same shape the relay uses: key:channel:thread. */
export function slackSessionKey(row: Pick<AgentSlackIdentity, "key">, channel: string, thread: string): string {
  return `${row.key}:${channel}:${thread}`;
}

/** The row the relay reads. It maps the app's identity onto the relay registry fields. */
export function relayBotRow(row: AgentSlackIdentity) {
  return {
    agent: row.key,
    role: row.name,
    name: row.name,
    app_id: row.appId,
    bot_user_id: row.botUserId,
    channel: null,
    vault: row.vault,
    route: row.route,
    avatar_hue: row.avatarHue,
  };
}
