import { ProviderLogo, type ProviderLogoVariant } from "@openbot/brand";
import { inferOrganizationFromEmail, onboardingGreetingName } from "@openbot/contracts/google-profile";
import type { CentralAuthUser } from "@openbot/contracts/ipc";
import { STARTER_TEAMS, starterTeamById } from "@openbot/contracts/team-templates";
import { Button, ChevronRight, Spinner } from "@openbot/ui";
import { AgentAvatar } from "@openbot/ui/features/agents/AgentAvatar";
import { useText } from "@openbot/ui/text";
import { createMemo, createUniqueId, For, Show } from "solid-js";
import { AnalyticsConsentRow, ConsentNotice } from "./AnalyticsConsent";
import { OnboardingProfileCard } from "./OnboardingProfileCard";
import type { OnboardingAvatarVariant } from "./onboarding-avatars";

interface FirstRunChoiceProps {
  team: readonly OnboardingAvatarVariant[];
  account?: CentralAuthUser | null | undefined;
  onUpdateAccountName?: ((name: string) => Promise<void>) | undefined;
  selectedTeamId: string;
  onSelectTeam: (teamId: string) => void;
  disabled: boolean;
  loading: boolean;
  reason: string;
  onStartFree: () => void;
  onUsePlan: () => void;
  analytics: boolean;
  onAnalyticsChange: (enabled: boolean) => void;
  onOpenTerms: () => void;
  onOpenPrivacy: () => void;
}

const PLAN_LOGOS: readonly ProviderLogoVariant[] = ["codex", "claude", "grok"];

export function FirstRunChoice(props: FirstRunChoiceProps) {
  const { t } = useText();
  const reasonId = createUniqueId();
  const freeDetailId = createUniqueId();
  const planDetailId = createUniqueId();
  const freeDescribedBy = () => (props.reason ? `${freeDetailId} ${reasonId}` : freeDetailId);
  const greetingName = createMemo(() => (props.account ? onboardingGreetingName(props.account) : null));
  const organizationDomain = createMemo(() =>
    props.account ? inferOrganizationFromEmail(props.account.email, props.account.organizationDomain) : null,
  );
  const selectedTeam = createMemo(() => starterTeamById(props.selectedTeamId));
  const titleText = () => {
    const name = greetingName();
    return name ? t("onboarding.choice.welcomeTitle", { name }) : t("onboarding.choice.title");
  };
  const descriptionText = () => {
    const org = organizationDomain();
    return org ? t("onboarding.choice.businessDescription", { org }) : t("onboarding.choice.teamDescription");
  };
  const launchLabel = () => {
    const org = organizationDomain();
    return org
      ? t("onboarding.choice.launchOrgTeam", { org })
      : t("onboarding.choice.launchTeam", { team: selectedTeam().name });
  };

  return (
    <>
      <h1 id="onboarding-title" class="first-run-choice-title">
        {titleText()}
      </h1>
      <p class="onboarding-description">{descriptionText()}</p>
      <Show when={props.account}>
        {(account) => (
          <OnboardingProfileCard
            account={account()}
            disabled={props.disabled}
            onUpdateName={props.onUpdateAccountName}
          />
        )}
      </Show>
      <section class="first-run-team-card" aria-label={t("onboarding.team.label")}>
        <fieldset class="first-run-team-tabs">
          <legend class="sr-only">{t("onboarding.team.choose")}</legend>
          <div class="first-run-team-tabs-row">
            <For each={STARTER_TEAMS}>
              {(candidate) => (
                <Button
                  type="button"
                  size="sm"
                  variant={candidate.id === selectedTeam().id ? "secondary" : "ghost"}
                  class="first-run-team-tab"
                  aria-pressed={candidate.id === selectedTeam().id ? "true" : "false"}
                  disabled={props.disabled}
                  onClick={() => props.onSelectTeam(candidate.id)}
                >
                  {candidate.name}
                </Button>
              )}
            </For>
          </div>
        </fieldset>
        <p class="first-run-team-summary">{selectedTeam().summary}</p>
        <ul class="first-run-team-roster" aria-label={selectedTeam().name}>
          <For each={selectedTeam().members}>
            {(member) => (
              <li class="first-run-team-member">
                <AgentAvatar
                  seed={member.avatarSeed}
                  hue={member.avatarHue}
                  motion="idle"
                  class="first-run-team-member-avatar"
                />
                <span class="first-run-team-member-text">
                  <strong>{member.name}</strong>
                  <span>{member.title}</span>
                </span>
              </li>
            )}
          </For>
        </ul>
        <div class="first-run-launch-stack">
          <Button
            type="button"
            variant="default"
            class="first-run-launch-button"
            disabled={props.disabled || props.loading}
            aria-busy={props.loading ? "true" : undefined}
            aria-describedby={freeDescribedBy()}
            onClick={() => props.onStartFree()}
          >
            <Show when={props.loading} fallback={launchLabel()}>
              <Spinner size="sm" label={t("onboarding.opening")} />
              <span>{t("onboarding.opening")}</span>
            </Show>
          </Button>
          <p class="first-run-launch-note" id={freeDetailId}>
            {t("onboarding.choice.launchNote")}
          </p>
        </div>
      </section>
      <div class="first-run-choice-rows first-run-choice-secondary">
        <Button
          type="button"
          variant="ghost"
          class="first-run-choice-row"
          disabled={props.disabled}
          aria-label={t("onboarding.choice.subscription")}
          aria-describedby={planDetailId}
          onClick={() => props.onUsePlan()}
        >
          <span class="first-run-choice-row-text">
            <strong>{t("onboarding.choice.subscription")}</strong>
            <span id={planDetailId}>{t("onboarding.choice.subscriptionDetail")}</span>
          </span>
          <span class="first-run-choice-logos" aria-hidden="true">
            <For each={PLAN_LOGOS}>
              {(provider) => <ProviderLogo provider={provider} class="first-run-choice-logo" />}
            </For>
          </span>
          <ChevronRight class="first-run-choice-row-chevron" aria-hidden="true" />
        </Button>
        <AnalyticsConsentRow
          checked={props.analytics}
          disabled={props.disabled}
          agents={props.team.slice(2, 5)}
          onChange={(enabled) => props.onAnalyticsChange(enabled)}
        />
      </div>
      <ConsentNotice onOpenTerms={() => props.onOpenTerms()} onOpenPrivacy={() => props.onOpenPrivacy()} />
      <Show when={props.reason}>
        {(reason) => (
          <p class="onboarding-next-reason first-run-choice-reason" id={reasonId}>
            {reason()}
          </p>
        )}
      </Show>
    </>
  );
}

export function FirstRunTeam(props: { team: readonly OnboardingAvatarVariant[] }) {
  return (
    <div class="first-run-choice-team" aria-hidden="true">
      <For each={props.team}>
        {(member) => (
          <AgentAvatar
            seed={member.seed}
            hue={member.hue}
            motion="idle"
            animationOffset={member.animationOffset}
            followPointer
            class="first-run-choice-avatar"
          />
        )}
      </For>
    </div>
  );
}
