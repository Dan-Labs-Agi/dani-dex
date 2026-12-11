import type { LaunchCatalogResult, RouterSkillEntry, SkillRoutePreview } from "@openbot/contracts/ipc";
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
import { createEffect, createSignal, For, Show } from "solid-js";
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

  const [skills, setSkills] = createSignal<RouterSkillEntry[]>([]);
  const [filter, setFilter] = createSignal("");
  const [prompt, setPrompt] = createSignal("");
  const [preview, setPreview] = createSignal<SkillRoutePreview | null>(null);
  const loadSkills = () => {
    appPort()
      .listRouterSkills()
      .then(setSkills)
      .catch(() => setFailed(true));
  };
  createEffect(() => undefined, loadSkills);
  const shown = () => {
    const needle = filter().trim().toLowerCase();
    return needle === ""
      ? skills()
      : skills().filter((skill) => `${skill.slug} ${skill.description}`.toLowerCase().includes(needle));
  };
  const tryPrompt = (text: string) => {
    setPrompt(text);
    if (text.trim() === "") {
      setPreview(null);
      return;
    }
    appPort()
      .previewSkillRoute({ prompt: text })
      .then((result) => (prompt() === text ? setPreview(result) : undefined))
      .catch(() => setFailed(true));
  };

  const install = () => {
    setBusy(true);
    appPort()
      .installLaunchCatalog()
      .then((result) => {
        setCatalog(result);
        setFailed(false);
        loadSkills();
        tryPrompt(prompt());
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

  // Skills the install just copied count too: its result lists them as installed, not existing.
  const present = () => {
    const current = catalog();
    return current === null ? 0 : Math.min(current.total, current.existing + current.installed);
  };
  const remaining = () => {
    const current = catalog();
    return current === null ? 0 : current.total - present();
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
                      installed: present(),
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
                {i18n.t(
                  busy()
                    ? "settings.skillRouter.installing"
                    : catalog() !== null && remaining() === 0
                      ? "settings.skillRouter.installedState"
                      : "settings.skillRouter.install",
                )}
              </Button>
            </ItemActions>
          </Item>
        </ItemGroup>
      </SettingsSection>
      <SettingsSection title={i18n.t("settings.skillRouter.try.title")}>
        <ItemGroup class="settings-modal-card">
          <Item data-settings-row="settings.skillRouter.try.title">
            <ItemContent>
              <ItemDescription>{i18n.t("settings.skillRouter.try.description")}</ItemDescription>
              <textarea
                class="settings-skill-router-input"
                rows={3}
                value={prompt()}
                placeholder={i18n.t("settings.skillRouter.try.placeholder")}
                onInput={(event) => tryPrompt(event.currentTarget.value)}
              />
              <Show when={preview()}>
                {(result) => (
                  <div class="settings-skill-router-result" data-chosen={result().chosen ? "true" : "false"}>
                    <ItemTitle>
                      {result().chosen
                        ? i18n.t("settings.skillRouter.try.chose", { name: result().chosen?.slug ?? "" })
                        : i18n.t(`settings.skillRouter.try.declined.${result().declined ?? "no-match"}`)}
                    </ItemTitle>
                    <For each={result().candidates}>
                      {(candidate) => (
                        <ItemDescription>
                          {`${candidate.score.toFixed(1)}  ${candidate.slug}  (${candidate.matched.join(", ")})`}
                        </ItemDescription>
                      )}
                    </For>
                  </div>
                )}
              </Show>
            </ItemContent>
          </Item>
        </ItemGroup>
      </SettingsSection>
      <SettingsSection title={i18n.t("settings.skillRouter.list.title", { count: skills().length })}>
        <ItemGroup class="settings-modal-card">
          <Item data-settings-row="settings.skillRouter.list.title">
            <ItemContent>
              <input
                class="settings-skill-router-input"
                type="search"
                value={filter()}
                placeholder={i18n.t("settings.skillRouter.list.filter")}
                onInput={(event) => setFilter(event.currentTarget.value)}
              />
            </ItemContent>
          </Item>
          <For each={shown()}>
            {(skill) => (
              <Item>
                <ItemContent>
                  <ItemTitle>{skill.slug}</ItemTitle>
                  <ItemDescription>{skill.description}</ItemDescription>
                </ItemContent>
              </Item>
            )}
          </For>
        </ItemGroup>
      </SettingsSection>
    </>
  );
}
