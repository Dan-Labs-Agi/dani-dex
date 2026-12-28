import {
  type AgentModelChoice,
  type AgentModelOption,
  type AgentStatus,
  DEFAULT_PROVIDER_ACCOUNT_ID,
  type ModelSwitchReason,
} from "@dani-dex/contracts/ipc";
import { sourceText } from "@dani-dex/i18n";

const MODEL_SWITCH_TEXT = {
  "usage-limit": "status.agent.modelSwitchedForLimit",
  "usage-limit-ended": "status.agent.modelReturnedAfterLimit",
  "provider-error": "status.agent.modelSwitchedForError",
  "provider-error-ended": "status.agent.modelReturnedAfterError",
} as const;

export function modelSwitchNote(
  {
    joined,
    left,
    reason,
    spent,
    email,
  }: {
    joined: AgentModelChoice;
    left: AgentModelChoice | undefined;
    reason: ModelSwitchReason;
    spent: boolean;
    email: boolean;
  },
  providers: AgentStatus["providers"],
  modelsOf: (choice: AgentModelChoice) => readonly AgentModelOption[],
): string {
  const accountOnly = left !== undefined && left.provider === joined.provider && left.model === joined.model;
  const name = (choice: AgentModelChoice, email: boolean) => {
    // The free route is one fixed row for people: never its endpoint or raw model id.
    if (/dani[-/]auto$/iu.test(choice.model)) return sourceText("status.provider.freeRouteName");
    const model =
      modelsOf(choice).find((option) => option.provider === choice.provider && option.id === choice.model)?.name ??
      choice.model;
    if (!accountOnly) return model;
    const id = choice.providerAccountId ?? DEFAULT_PROVIDER_ACCOUNT_ID;
    const account = providers
      ?.find((status) => status.id === choice.provider)
      ?.accounts?.find((candidate) => candidate.id === id);
    const accountName = account?.label || (email ? account?.email : null);
    return accountName ? `${accountName} · ${model}` : model;
  };
  const model = name(joined, email);
  if (spent && left)
    return sourceText("status.agent.modelSwitchedForSpentBalance", { previous: name(left, email), model });
  if (reason === "model-removed")
    return sourceText("status.agent.modelSwitchedForRemovedModel", {
      previous: name(left ?? joined, email),
      model,
    });
  return sourceText(MODEL_SWITCH_TEXT[reason], { model });
}
