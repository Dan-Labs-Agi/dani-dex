import { type AgentWelcomeUser, agentWelcomeMessage } from "@dani-dex/contracts/agent-welcome";
import { appLanguageOption } from "@dani-dex/i18n/languages";
import { currentText } from "../../text";
import type { FirstAgentDraft } from "./FirstAgentSetup";

export function createAgentInitialMessage(
  draft: Pick<FirstAgentDraft, "purpose">,
  welcomeSupported: boolean,
  user?: AgentWelcomeUser | null,
): string {
  if (welcomeSupported) {
    return agentWelcomeMessage({ language: appLanguageOption(currentText().locale()).label, user: user ?? null });
  }
  const purpose = draft.purpose.trim();
  return purpose ? `Your ongoing role is: ${purpose}` : "Greet me briefly.";
}
