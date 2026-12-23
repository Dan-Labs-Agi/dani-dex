import type { AgentPersonaListing } from "@dani-dex/contracts/team-protocol/agent-personas-v1";
import { Bot, Button, Heading, Text } from "@dani-dex/ui";
import { useText } from "@dani-dex/ui/text";
import { createEffect, createStore, For, Match, Show, Switch } from "solid-js";
import { DetailState, MissingNotice } from "./MarketplaceParts";
import { MarketplaceSearch } from "./MarketplaceSkills";
import type { MarketplaceModel } from "./marketplace-model";
import type { MarketplaceScope } from "./marketplace-view";

export function PersonaLibrary(props: { scope: MarketplaceScope }) {
  const { t, errorMessage } = useText();
  const [state, set] = createStore<{
    rows: AgentPersonaListing[];
    status: "loading" | "loaded" | "failed";
    starting: string | null;
    error: string | null;
  }>({ rows: [], status: "loading", starting: null, error: null });
  const matches = () => {
    const query = props.scope.nav.state.query.trim().toLowerCase();
    return state.rows.filter((row) =>
      [row.name, row.id, ...row.aliases].some((value) => value.toLowerCase().includes(query)),
    );
  };
  async function load(personas: MarketplaceModel["personas"]) {
    if (!personas) return;
    set((draft) => {
      draft.status = "loading";
    });
    try {
      const rows = await personas.list();
      set((draft) => {
        draft.rows = rows;
        draft.status = "loaded";
      });
    } catch {
      set((draft) => {
        draft.status = "failed";
      });
    }
  }
  createEffect(
    () => props.scope.model.personas,
    (personas) => {
      void load(personas);
    },
  );

  async function start(id: string) {
    if (state.starting) return;
    set((draft) => {
      draft.starting = id;
      draft.error = null;
    });
    try {
      await props.scope.model.personas?.start(id);
    } catch (error) {
      const message = errorMessage(error, t("marketplace.personas.failed"));
      set((draft) => {
        draft.error = message;
      });
    } finally {
      set((draft) => {
        draft.starting = null;
      });
    }
  }
  return (
    <div class="marketplace-view marketplace-browse">
      <header class="marketplace-browse-head">
        <div class="marketplace-browse-copy">
          <Heading as="h3" size="lg" class="marketplace-browse-title">
            {t("marketplace.tab.personas")}
          </Heading>
          <Text as="p" variant="body" tone="muted">
            {t("marketplace.personas.description")}
          </Text>
        </div>
        <div class="marketplace-toolbar">
          <MarketplaceSearch nav={props.scope.nav} label={t("marketplace.personas.search")} />
        </div>
      </header>
      <Show when={state.error}>{(message) => <MissingNotice>{message()}</MissingNotice>}</Show>
      <DetailState
        status={state.status}
        loadingLabel={t("marketplace.personas.loading")}
        onRetry={() => void load(props.scope.model.personas)}
      >
        <Switch>
          <Match when={matches().length === 0}>
            <Text as="p" variant="body" tone="muted">
              {t("marketplace.personas.empty")}
            </Text>
          </Match>
          <Match when={matches().length > 0}>
            <ul class="marketplace-app-list">
              <For each={matches()} keyed={(row) => row.id}>
                {(row) => (
                  <li class="marketplace-app-row">
                    <Bot aria-hidden="true" />
                    <span class="marketplace-app-row-copy">
                      <span class="marketplace-app-row-name">{row().name}</span>
                      <span class="marketplace-app-row-tagline">{row().description}</span>
                    </span>
                    <span class="marketplace-app-row-status">
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={state.starting !== null}
                        aria-label={t("marketplace.personas.startNamed", { name: row().name })}
                        onClick={() => void start(row().id)}
                      >
                        {t(
                          state.starting === row().id ? "marketplace.personas.starting" : "marketplace.personas.start",
                        )}
                      </Button>
                    </span>
                  </li>
                )}
              </For>
            </ul>
          </Match>
        </Switch>
      </DetailState>
    </div>
  );
}
