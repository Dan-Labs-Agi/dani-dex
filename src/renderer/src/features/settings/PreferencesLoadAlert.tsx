import { Alert, AlertActions, AlertContent, AlertDescription, AlertIcon, Button, TriangleAlert } from "@dani-dex/ui";
import { useText } from "@dani-dex/ui/text";
import { Show } from "solid-js";

export function PreferencesLoadAlert(props: { failed: boolean | undefined; onRetry: (() => void) | undefined }) {
  const { t } = useText();
  return (
    <Show when={props.failed}>
      <Alert tone="danger" role="alert" report={{ operation: "settings", source: "system", cause_code: "unknown" }}>
        <AlertIcon>
          <TriangleAlert aria-hidden="true" />
        </AlertIcon>
        <AlertContent>
          <AlertDescription>{t("settings.preferences.loadFailed")}</AlertDescription>
        </AlertContent>
        <Show when={props.onRetry}>
          {(retry) => (
            <AlertActions>
              <Button type="button" variant="outline" size="sm" onClick={() => retry()()}>
                {t("common.retry")}
              </Button>
            </AlertActions>
          )}
        </Show>
      </Alert>
    </Show>
  );
}
