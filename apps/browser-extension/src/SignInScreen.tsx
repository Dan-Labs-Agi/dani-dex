import type { CentralAuthState } from "@dani-dex/contracts/ipc";
import { Button } from "@dani-dex/ui";
import { AccountLogin } from "@dani-dex/ui/features/account/AccountLogin";
import { AccountStage } from "@dani-dex/ui/features/account/AccountStage";
import { useText } from "@dani-dex/ui/text";
import { createSignal, Show } from "solid-js";
import { SignInIssue, signInOutcome, signInWithWeb } from "./account";
import { track } from "./analytics";
import type { ExtensionSession } from "./extension-storage";

interface SignInScreenProps {
  login: CentralAuthState;
  onRetry: () => Promise<void>;
  onRequestEmailCode: (email: string) => Promise<void>;
  onVerifyEmailCode: (challengeId: string, code: string, referralCode?: string) => Promise<void>;
  onReset: () => Promise<void>;
  onSignedIn: (session: ExtensionSession) => Promise<void>;
}

export function SignInScreen(props: SignInScreenProps) {
  const { t, sourceText } = useText();
  const [withCode, setWithCode] = createSignal(false);
  const [pending, setPending] = createSignal(false);
  const [issue, setIssue] = createSignal<string | null>(null);

  async function signIn() {
    setPending(true);
    setIssue(null);
    try {
      await props.onSignedIn(await signInWithWeb());
    } catch (error) {
      void track("account_sign_in_completed", { method: "web", ...signInOutcome(error) });
      setIssue(
        error instanceof SignInIssue
          ? sourceText(error.issue.message)
          : error instanceof Error
            ? error.message
            : t("extension.signIn.failed"),
      );
    } finally {
      setPending(false);
    }
  }

  return (
    <Show
      when={!withCode() && props.login.status !== "loading"}
      fallback={
        <AccountLogin
          state={props.login}
          onRetry={props.onRetry}
          onRequestEmailCode={props.onRequestEmailCode}
          onVerifyEmailCode={props.onVerifyEmailCode}
          onReset={props.onReset}
          inviteField
        />
      }
    >
      <AccountStage>
        <section
          class="account-login"
          aria-labelledby="extension-sign-in-title"
          aria-describedby="extension-sign-in-description"
        >
          <div class="account-login-copy">
            <h1 id="extension-sign-in-title" class="account-login-title">
              {t("extension.signIn.title")}
            </h1>
            <p id="extension-sign-in-description" class="account-login-description">
              {pending() ? t("extension.signIn.waiting") : t("extension.signIn.description")}
            </p>
          </div>
          <div class="account-login-panel">
            <div class="account-login-form">
              <Show when={issue()}>
                {(text) => (
                  <p class="account-login-error" role="alert">
                    {text()}
                  </p>
                )}
              </Show>
              <Button
                variant="default"
                type="button"
                class="account-login-primary"
                disabled={pending()}
                onClick={() => void signIn()}
              >
                {t("extension.signIn.withWeb")}
              </Button>
              <Button variant="ghost" type="button" disabled={pending()} onClick={() => setWithCode(true)}>
                {t("extension.signIn.withCode")}
              </Button>
            </div>
          </div>
        </section>
      </AccountStage>
    </Show>
  );
}
