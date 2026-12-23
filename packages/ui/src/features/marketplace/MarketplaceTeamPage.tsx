import type { TeamBlueprint } from "@dani-dex/contracts/team-blueprint";
import { Button, Heading, Input, Text } from "@dani-dex/ui";
import { useText } from "@dani-dex/ui/text";
import { createStore, For, Show } from "solid-js";
import type { MarketplaceScope } from "./marketplace-view";

export function MarketplaceTeamPage(props: { scope: MarketplaceScope; blueprint: TeamBlueprint }) {
  const { t } = useText();
  const [state, setState] = createStore({
    inputs: Object.fromEntries(props.blueprint.inputs.map(({ key, example }) => [key, example ?? ""])),
    installing: false,
    failed: false,
  });
  const install = async () => {
    const installTeam = props.scope.model.installTeamBlueprint;
    if (!installTeam || state.installing) return;
    setState((draft) => {
      draft.installing = true;
      draft.failed = false;
    });
    try {
      await installTeam({ id: props.blueprint.id, inputs: { ...state.inputs } });
    } catch {
      setState((draft) => {
        draft.failed = true;
      });
    } finally {
      setState((draft) => {
        draft.installing = false;
      });
    }
  };

  return (
    <div class="marketplace-view marketplace-browse">
      <header class="marketplace-browse-head">
        <div class="marketplace-browse-copy">
          <Heading as="h3" size="lg">
            {props.blueprint.name}
          </Heading>
          <Text as="p" tone="muted">
            {props.blueprint.tagline}
          </Text>
        </div>
        <Show when={props.scope.model.installTeamBlueprint}>
          <Button type="button" loading={state.installing} disabled={state.installing} onClick={() => void install()}>
            {t(state.installing ? "marketplace.team.installing" : "marketplace.team.install")}
          </Button>
        </Show>
      </header>
      <Show when={state.failed}>
        <Text as="p" role="alert">
          {t("marketplace.team.installFailed")}
        </Text>
      </Show>
      <Show when={props.blueprint.inputs.length > 0}>
        <section class="marketplace-browse-copy">
          <Heading as="h4" size="sm">
            {t("marketplace.team.inputs")}
          </Heading>
          <Text as="p" variant="body-sm" tone="muted">
            {t("marketplace.team.inputHint")}
          </Text>
          <For each={props.blueprint.inputs}>
            {(input) => (
              <label>
                <Text as="span" variant="body-sm">
                  {input.label}
                </Text>
                <Input
                  value={state.inputs[input.key] ?? ""}
                  maxlength={400}
                  disabled={state.installing}
                  onInput={(event) => {
                    const value = event.currentTarget.value;
                    setState((draft) => {
                      draft.inputs[input.key] = value;
                    });
                  }}
                />
              </label>
            )}
          </For>
        </section>
      </Show>
      <section class="marketplace-browse-copy">
        <Heading as="h4" size="sm">
          {t("marketplace.team.members", { count: props.blueprint.agents.length })}
        </Heading>
        <div class="marketplace-skill-featured-grid">
          <For each={props.blueprint.agents}>
            {(agent) => (
              <article class="marketplace-card">
                <Heading as="h5" size="sm">
                  {agent.name}
                </Heading>
                <Text as="p" variant="body-sm">
                  {agent.title}
                </Text>
                <Text as="p" variant="caption" tone="muted">
                  {agent.skills.join(" · ")}
                </Text>
              </article>
            )}
          </For>
        </div>
      </section>
      <section class="marketplace-browse-copy">
        <Heading as="h4" size="sm">
          {t("marketplace.team.guardrails")}
        </Heading>
        <ul>
          <For each={props.blueprint.guardrails}>{(guardrail) => <li>{guardrail}</li>}</For>
        </ul>
      </section>
    </div>
  );
}
