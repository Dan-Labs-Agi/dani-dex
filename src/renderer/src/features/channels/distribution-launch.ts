import type { ChannelCommand, CreateAgentInput } from "@openbot/contracts/ipc";

const roles = [
  [
    "Distribution Lead",
    "Coordinate the Reddit, X, LinkedIn and UGC specialists. Check account access before assigning publishing work. Give the user one status with the account, post link or failure for each destination.",
  ],
  [
    "Reddit Specialist",
    "Use Postiz for Reddit. Check subreddit rules, flair and account eligibility. Publish only a specific post the user authorized to the specified subreddit. Never mass-post or redirect to another subreddit on failure.",
  ],
  [
    "X Specialist",
    "Use Postiz for X. Check the length, media and links. Publish only the post the user authorized to the specified handle. Do not automate replies, follows or likes.",
  ],
  [
    "LinkedIn Specialist",
    "Use Postiz for LinkedIn. Check whether the intended destination is a personal profile or an organization page. Publish only the specific post the user authorized to that destination.",
  ],
  [
    "UGC Producer",
    "Create real downloadable media, not a proposal. Use assets the user owns or has approved, or generate original media with the existing media tools when requested. Never invent testimonials or use an unapproved likeness. Attach the result to this group chat.",
  ],
] as const;

const instructions = [
  "Handle one run per request; do not create a recurring routine unless the user asks for a cadence.",
  "Use only the connected Postiz integration to publish to social channels. Do not sign in to or automate social sites directly, ask for credentials, scrape feeds, or switch accounts on a failure.",
  "List accounts and check platform settings first. If an account is missing, ambiguous, or fails authorization, report it and do not guess or publish.",
  "Keep publishing off until the user explicitly authorizes the specific content and destination. Never infer those details from account access. If authorized, the lead assigns each platform specialist one task and records the actual result; do not repeat a write with an unknown outcome.",
  "For media, use the existing generation and attachment tools. If Postiz returns an HTTPS media file, use the desktop browser download flow and wait for completion before attaching the local file. Never claim a download, draft, or publish succeeded unless the tool confirms it.",
].join("\n");

const kickoff = [
  "Start one Distribution run. Do not publish or schedule any post.",
  "If Postiz is not connected, tell the user here that the team is ready but waiting for access. Ask them to complete the Postiz sign-in in Marketplace and connect any missing social accounts in Postiz. Do not ask for any other input to start the readiness check. Resume when the chat tells you the access is available.",
  "List connected Postiz integrations. Assign a readiness check to each of the Reddit, X and LinkedIn specialists, and ask the UGC Producer to report which video creation and download tools are available without spending credits.",
  "Report the available or missing accounts and any blockers in this group chat. If a platform has more than one account, list the choices without selecting one. Save the report as distribution-readiness.md in your workspace and attach the file using openbot.attach_files_to_response so the user can download it.",
].join(" ");

export interface DistributionRun {
  channelId: string;
  leadAgentId: string;
}

export function distributionGrantCommand({ channelId, leadAgentId }: DistributionRun): ChannelCommand {
  return {
    type: "send",
    operationId: crypto.randomUUID(),
    channelId,
    text: "Postiz is connected. Check the connected social accounts, run the Distribution readiness checks and report the result in this chat. Do not publish or schedule any post.",
    recipientAgentId: leadAgentId,
    replyToMessageId: null,
    attachmentDraftIds: [],
  };
}

interface DistributionLaunchCalls {
  createAgent(input: CreateAgentInput): Promise<{ id: string }>;
  command(input: ChannelCommand): Promise<unknown>;
}

export function createDistributionLaunch(name: string) {
  const channelId = crypto.randomUUID();
  const saveId = crypto.randomUUID();
  const sendId = crypto.randomUUID();
  const inputs = roles.map(
    ([name, description]): CreateAgentInput => ({
      name,
      description,
      avatarSeed: crypto.randomUUID(),
      avatarHue: null,
      operationId: crypto.randomUUID(),
      initialMessage:
        "This is setup for a Distribution group chat. Do not use tools or start work here. Wait for your assignment in that group chat.",
    }),
  );
  const members: { agentId: string }[] = [];
  let saved = false;
  let sent = false;
  return async (calls: DistributionLaunchCalls, signal: AbortSignal): Promise<DistributionRun> => {
    for (const input of inputs.slice(members.length)) {
      signal.throwIfAborted();
      const agent = await calls.createAgent(input);
      members.push({ agentId: agent.id });
    }
    const leadAgentId = members[0]?.agentId;
    if (!leadAgentId) throw new Error("The Distribution lead was not created.");
    if (!saved) {
      signal.throwIfAborted();
      await calls.command({
        type: "save",
        operationId: saveId,
        channelId,
        draft: {
          name,
          title: "",
          instructions,
          members,
          leadAgentId,
          browser: members[4] ? { kind: "member", agentId: members[4].agentId } : { kind: "none" },
          icon: { name: "megaphone", hue: 6 },
        },
      });
      saved = true;
    }
    if (!sent) {
      signal.throwIfAborted();
      await calls.command({
        type: "send",
        operationId: sendId,
        channelId,
        text: kickoff,
        recipientAgentId: leadAgentId,
        replyToMessageId: null,
        attachmentDraftIds: [],
      });
      sent = true;
    }
    return { channelId, leadAgentId };
  };
}
