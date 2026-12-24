import { Button, ErrorReference } from "@dani-dex/ui";
import { AccountStage } from "@dani-dex/ui/features/account/AccountStage";
import { useText } from "@dani-dex/ui/text";
import { useSetup } from "./onboarding-context";

export function SetupReadError() {
  const { t } = useText();
  const setup = useSetup();
  return (
    <AccountStage>
      <section
        class="account-login"
        aria-labelledby="setup-read-error-title"
        aria-describedby="setup-read-error-description"
      >
        <div class="account-login-copy">
          <h1 id="setup-read-error-title" class="account-login-title">
            {t("onboarding.readFailed.title")}
          </h1>
          <p id="setup-read-error-description" class="account-login-description">
            {t("onboarding.readFailed.description")}
          </p>
        </div>
        <div class="account-login-panel">
          <ErrorReference reference={setup.setupReadReference()} />
          <Button
            variant="default"
            type="button"
            class="account-login-primary"
            loading={setup.setupReadRetrying()}
            loadingLabel={t("common.loading")}
            onClick={() => void setup.retrySetupRead()}
          >
            {t("common.retry")}
          </Button>
          <div class="account-login-code-actions setup-read-error-actions">
            <Button
              variant="ghost"
              size="sm"
              type="button"
              class="account-login-code-action"
              disabled={setup.setupReadRetrying()}
              onClick={setup.setUpAgain}
            >
              {t("onboarding.readFailed.setUpAgain")}
            </Button>
          </div>
        </div>
      </section>
    </AccountStage>
  );
}
