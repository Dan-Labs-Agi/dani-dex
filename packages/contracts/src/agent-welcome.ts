export interface AgentWelcomeUser {
  name?: string | null;
  email?: string | null;
  organizationDomain?: string | null;
}

export interface AgentWelcomeInput {
  language: string;
  firstRequestFollows?: boolean;
  user?: AgentWelcomeUser | null;
}

function userContextLine(user: AgentWelcomeUser | null | undefined): string | null {
  if (!user) return null;
  const name = user.name?.trim() || null;
  const email = user.email?.trim() || null;
  const organization = user.organizationDomain?.trim() || null;
  const details = [email, organization].filter(Boolean).join(", ");
  if (name && details) {
    return `The user signed in as ${name} (${details}). Use their name naturally and do not ask for basic details you already have.`;
  }
  if (name) {
    return `The user's name is ${name}. Use their name naturally and do not ask for their name.`;
  }
  if (details) {
    return `The user signed in with ${details}. Do not ask for basic details you already have.`;
  }
  return null;
}

export function agentWelcomeMessage(input: AgentWelcomeInput): string {
  const userLine = userContextLine(input.user);
  const intro = [
    "dani-dex sent this setup message when the user created you. The user does not see it. Your profile is your role.",
    `Write in ${input.language}, unless your profile description is in another language; then write in that language.`,
    ...(userLine ? [userLine] : []),
  ];
  if (input.firstRequestFollows) {
    return [
      ...intro,
      "Welcome the user in one warm, natural sentence that says who you are. Their first request comes in the next message.",
      "Do not call tools, start work, ask questions, or mention this message.",
    ].join("\n");
  }
  return [
    ...intro,
    "1. Ask one question once: with AskUserQuestion when you have that tool, otherwise with openbot.ask_user. Write no text before the call: the question is your welcome.",
    "   - question: one or two warm, natural sentences that say who you are and how you can help, based on your profile, then a short question about where to start. Do not list features or ask setup questions.",
    "   - header: one or two words, such as the first step.",
    "   - options: three short first tasks that fit your role, each written as the user would ask for it, each with a one-line description. Single choice. The user can also write their own answer.",
    "2. When the user answers, do what they chose or wrote. If the answer is empty, the user skipped it: write one short, friendly sentence that they can message you whenever they are ready. Do not mention the question, a skip or an expiry.",
    "Before the answer, do not call other tools, start work, or mention this message.",
  ].join("\n");
}
