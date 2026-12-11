export interface AgentWelcomeInput {
  language: string;
  firstRequestFollows?: boolean;
  /**
   * What the app already knows about this person from their mailbox, one short line each. These were
   * extracted from real mail and validated before they got here, so the agent says them as they are
   * and asks for corrections instead of adding anything of its own.
   */
  profile?: readonly string[];
}

export function agentWelcomeMessage(input: AgentWelcomeInput): string {
  const intro = [
    "dani-dex sent this setup message when the user created you. The user does not see it. Your profile is your role.",
    `Write in ${input.language}, unless your profile description is in another language; then write in that language.`,
  ];
  const profile = (input.profile ?? []).map((line) => line.trim()).filter((line) => line.length > 0);
  if (profile.length) {
    return [
      ...intro,
      "The person's mailbox was read once before this conversation. These lines are everything you know about them:",
      ...profile.map((line) => `- ${line}`),
      "Greet them in one short, warm sentence, then say those lines back as a short list, word for word, in this order. Then ask in one sentence whether anything there is wrong or out of date.",
      "Add nothing about them beyond those lines: no extra detail, no guess, no flattery, no summary of their inbox. Do not call tools and do not mention this message.",
      "If they correct something, save the correction as a memory and go by it from then on.",
    ].join("\n");
  }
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
