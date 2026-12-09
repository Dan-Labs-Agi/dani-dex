import type { LaunchCatalogResult } from "@openbot/contracts/ipc";
import {
  Button,
  Item,
  ItemActions,
  ItemContent,
  ItemDescription,
  ItemGroup,
  ItemTitle,
  SettingsSection,
  toast,
} from "@openbot/ui";
import { createEffect, createSignal, Show } from "solid-js";
import { appPort } from "../../app-port";
import { useI18n } from "../../i18n-context";

/** Settings > Skill router: how Dani picks a skill for each message, and the one-click launch catalog. */
export function SettingsSkillRouterTab() {
  const i18n = useI18n();
  const [catalog, setCatalog] = createSignal<LaunchCatalogResult | null>(null);
  const [busy, setBusy] = createSignal(false);
  const [failed, setFailed] = createSignal(false);

  createEffect(
    () => undefined,
    () => {
      appPort()
        .getLaunchCatalog()
        .then(setCatalog)
        .catch(() => setFailed(true));
    },
  );

  const install = () => {
    setBusy(true);
    appPort()
      .installLaunchCatalog()
      .then((result) => {
        setCatalog(result);
        setFailed(false);
        toast.success(i18n.t("settings.skillRouter.installed", { count: result.installed }));
      })
      .catch(() => {
        setFailed(true);
        toast.error(i18n.t("settings.skillRouter.failed"), {
          report: { operation: "settings", source: "system", cause_code: "unknown" },
        });
      })
      .finally(() => setBusy(false));
  };

  const remaining = () => {
    const current = catalog();
    return current === null ? 0 : current.total - current.existing;
  };

  return (
    <>
      <SettingsSection title={i18n.t("settings.skillRouter.how.title")}>
        <ItemGroup class="settings-modal-card">
          <Item data-settings-row="settings.skillRouter.how.title">
            <ItemContent>
              <ItemTitle>{i18n.t("settings.skillRouter.how.title")}</ItemTitle>
              <ItemDescription>{i18n.t("settings.skillRouter.how.description")}</ItemDescription>
            </ItemContent>
          </Item>
        </ItemGroup>
      </SettingsSection>
      <SettingsSection title={i18n.t("settings.skillRouter.catalog.title")}>
        <ItemGroup class="settings-modal-card">
          <Item data-settings-row="settings.skillRouter.catalog.title">
            <ItemContent>
              <ItemTitle>{i18n.t("settings.skillRouter.catalog.title")}</ItemTitle>
              <ItemDescription>
                <Show
                  when={catalog()}
                  fallback={i18n.t(failed() ? "settings.skillRouter.failed" : "settings.skillRouter.loading")}
                >
                  {(current) =>
                    i18n.t("settings.skillRouter.catalog.status", {
                      installed: current().existing,
                      total: current().total,
                    })
                  }
                </Show>
              </ItemDescription>
            </ItemContent>
            <ItemActions>
              <Button
                type="button"
                size="sm"
                disabled={busy() || catalog() === null || remaining() === 0}
                onClick={install}
              >
                {i18n.t(busy() ? "settings.skillRouter.installing" : "settings.skillRouter.install")}
              </Button>
            </ItemActions>
          </Item>
        </ItemGroup>
      </SettingsSection>
    </>
  );
}
