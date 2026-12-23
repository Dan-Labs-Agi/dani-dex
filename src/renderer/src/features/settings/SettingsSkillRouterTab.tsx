import type { LaunchCatalogResult, RouterSkillEntry, SkillRoutePreview } from "@dani-dex/contracts/ipc";
import {
  Button,
  Input,
  Item,
  ItemActions,
  ItemContent,
  ItemDescription,
  ItemGroup,
  ItemTitle,
  SettingsSection,
  Textarea,
  toast,
} from "@dani-dex/ui";
import { createEffect, createSignal, For, Show } from "solid-js";
import { appPort } from "../../app-port";
import { useI18n } from "../../i18n-context";

const DECLINE_LABEL = {
  empty: "settings.skillRouter.try.declined.empty",
  "no-match": "settings.skillRouter.try.declined.no-match",
  "low-score": "settings.skillRouter.try.declined.low-score",
  "close-call": "settings.skillRouter.try.declined.close-call",
  blocked: "settings.skillRouter.try.declined.blocked",
} as const;

const ISSUE_TEXT = {
  duplicate: "settings.skillRouter.catalog.issue.duplicate",
  invalid: "settings.skillRouter.catalog.issue.invalid",
  unreadable: "settings.skillRouter.catalog.issue.unreadable",
  conflict: "settings.skillRouter.catalog.issue.conflict",
  copyFailed: "settings.skillRouter.catalog.issue.copyFailed",
  missing: "settings.skillRouter.catalog.issue.missing",
} as const satisfies Record<LaunchCatalogResult["issues"][number]["reason"], string>;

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
        if (result.skipped === 0) toast.success(i18n.t("settings.skillRouter.installed", { count: result.installed }));
        else toast.warning(i18n.t("settings.skillRouter.catalog.skipped", { count: result.skipped }));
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
          <Show when={catalog()?.issues.length}>
            <Item>
              <ItemContent>
                <ItemTitle>
                  {i18n.t("settings.skillRouter.catalog.skipped", { count: catalog()?.skipped ?? 0 })}
                </ItemTitle>
                <For each={catalog()?.issues}>
                  {(issue) => (
                    <ItemDescription>
                      {issue.entry}: {i18n.t(ISSUE_TEXT[issue.reason])}
                    </ItemDescription>
                  )}
                </For>
              </ItemContent>
            </Item>
          </Show>
        </ItemGroup>
      </SettingsSection>
      <SettingsSection title={i18n.t("settings.skillRouter.try.title")}>
        <ItemGroup class="settings-modal-card">
          <Item data-settings-row="settings.skillRouter.try.title">
            <ItemContent>
              <ItemDescription>{i18n.t("settings.skillRouter.try.description")}</ItemDescription>
              <Textarea
                class="settings-skill-router-input"
                rows={3}
                value={prompt()}
                placeholder={i18n.t("settings.skillRouter.try.placeholder")}
                onValueChange={tryPrompt}
              />
              <Show when={preview()}>
                {(result) => (
                  <div class="settings-skill-router-result" data-chosen={result().chosen ? "true" : "false"}>
                    <Show
                      when={result().chosen}
                      fallback={
                        <div class="settings-skill-router-verdict">
                          {i18n.t(DECLINE_LABEL[result().declined ?? "no-match"])}
                        </div>
                      }
                    >
                      {(winner) => (
                        <div class="settings-skill-router-winner">
                          <div class="settings-skill-router-winner-head">
                            <span class="settings-skill-router-verdict">
                              {i18n.t("settings.skillRouter.try.chose", { name: winner().slug })}
                            </span>
                            <span class="settings-skill-router-pill" data-strong="true">
                              {winner().score.toFixed(1)}
                            </span>
                          </div>
                          <p class="settings-skill-router-blurb">{winner().description}</p>
                          <div class="settings-skill-router-words">
                            <For each={winner().matched}>
                              {(word) => <span class="settings-skill-router-word">{word}</span>}
                            </For>
                          </div>
                        </div>
                      )}
                    </Show>
                    <div class="settings-skill-router-rows">
                      <For each={result().candidates.filter((candidate) => candidate.slug !== result().chosen?.slug)}>
                        {(candidate) => (
                          <div class="settings-skill-router-row">
                            <span class="settings-skill-router-pill">{candidate.score.toFixed(1)}</span>
                            <span class="settings-skill-router-slug">{candidate.slug}</span>
                            <span class="settings-skill-router-matched">{candidate.matched.join(", ")}</span>
                          </div>
                        )}
                      </For>
                    </div>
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
              <Input
                class="settings-skill-router-input"
                type="search"
                value={filter()}
                placeholder={i18n.t("settings.skillRouter.list.filter")}
                onValueChange={setFilter}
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
