import { inferOrganizationFromEmail, onboardingSuggestedName } from "@dani-dex/contracts/google-profile";
import { INPUT_LIMITS } from "@dani-dex/contracts/input-limits";
import type { CentralAuthUser } from "@dani-dex/contracts/ipc";
import { Badge, Button, Input, UserAvatar } from "@dani-dex/ui";
import { useText } from "@dani-dex/ui/text";
import { createEffect, createMemo, createStore, Show } from "solid-js";

export interface OnboardingProfileCardProps {
  account: CentralAuthUser;
  disabled?: boolean;
  onUpdateName?: ((name: string) => Promise<void>) | undefined;
}

interface ProfileEditState {
  editing: boolean;
  draft: string;
  saving: boolean;
  error: string;
}

export function OnboardingProfileCard(props: OnboardingProfileCardProps) {
  const { t, errorMessage } = useText();
  const suggestedName = createMemo(() => onboardingSuggestedName(props.account));
  const organization = createMemo(() =>
    inferOrganizationFromEmail(props.account.email, props.account.organizationDomain),
  );
  const [state, setState] = createStore<ProfileEditState>({
    editing: false,
    draft: "",
    saving: false,
    error: "",
  });

  createEffect(suggestedName, (value) => {
    setState((current) => {
      if (!current.editing) current.draft = value;
    });
  });

  function startEditing(): void {
    setState((current) => {
      current.editing = true;
      current.draft = suggestedName();
      current.error = "";
    });
  }

  function cancelEditing(): void {
    setState((current) => {
      current.editing = false;
      current.draft = suggestedName();
      current.error = "";
    });
  }

  async function saveName(event: SubmitEvent): Promise<void> {
    event.preventDefault();
    if (!props.onUpdateName || state.saving) return;
    const trimmed = state.draft.replace(/\s+/gu, " ").trim();
    if (!trimmed) {
      setState((current) => {
        current.error = t("onboarding.profile.nameRequired");
      });
      return;
    }
    setState((current) => {
      current.saving = true;
      current.error = "";
    });
    try {
      await props.onUpdateName(trimmed);
      setState((current) => {
        current.saving = false;
        current.editing = false;
        current.draft = trimmed;
      });
    } catch (cause) {
      setState((current) => {
        current.saving = false;
        current.error = errorMessage(cause, t("onboarding.profile.saveFailed"));
      });
    }
  }

  return (
    <section class="onboarding-profile-card" aria-label={t("onboarding.profile.label")}>
      <UserAvatar
        user={{
          name: suggestedName() || props.account.name,
          email: props.account.email,
          avatarUrl: props.account.avatarUrl,
        }}
        class="onboarding-profile-avatar"
        decorative
      />
      <Show
        when={state.editing}
        fallback={
          <>
            <div class="onboarding-profile-details">
              <div class="onboarding-profile-heading">
                <strong class="onboarding-profile-name">{suggestedName() || props.account.email}</strong>
                <Show when={organization()}>{(domain) => <Badge variant="outline">{domain()}</Badge>}</Show>
              </div>
              <Show when={suggestedName()}>
                <span class="onboarding-profile-email">{props.account.email}</span>
              </Show>
            </div>
            <Show when={props.onUpdateName}>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                class="onboarding-profile-edit"
                disabled={props.disabled}
                onClick={startEditing}
              >
                {t("common.edit")}
              </Button>
            </Show>
          </>
        }
      >
        <form class="onboarding-profile-form" onSubmit={(event) => void saveName(event)}>
          <div class="onboarding-profile-form-row">
            <Input
              type="text"
              size="sm"
              class="onboarding-profile-input"
              aria-label={t("onboarding.profile.nameLabel")}
              placeholder={t("onboarding.profile.namePlaceholder")}
              maxlength={INPUT_LIMITS.accountName}
              value={state.draft}
              disabled={props.disabled || state.saving}
              onValueChange={(value) =>
                setState((current) => {
                  current.draft = value;
                  current.error = "";
                })
              }
            />
            <Button
              type="submit"
              variant="default"
              size="sm"
              disabled={props.disabled || state.saving}
              loading={state.saving}
            >
              {t("common.save")}
            </Button>
            <Button type="button" variant="ghost" size="sm" disabled={state.saving} onClick={cancelEditing}>
              {t("common.cancel")}
            </Button>
          </div>
          <Show when={state.error}>
            {(error) => (
              <p class="onboarding-profile-error" role="alert">
                {error()}
              </p>
            )}
          </Show>
        </form>
      </Show>
    </section>
  );
}
