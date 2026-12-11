import type { PersonaResolutionView, PersonaStartResult, PersonaSummary } from "@openbot/contracts/ipc";
import { Button, Heading, Input, Search, Text } from "@openbot/ui";
import { useText } from "@openbot/ui/text";
import { createSignal, For, Match, Show, Switch } from "solid-js";
import type { MarketplaceScope } from "./marketplace-view";

function PersonaFacts(props: { persona: PersonaSummary }) {
  const { t } = useText();
  const route = () =>
    props.persona.modelRoute
      ? `${props.persona.modelRoute.provider} / ${props.persona.modelRoute.model}`
      : t("marketplace.personas.route.appDefault");
  const onOff = (on: boolean) => (on ? t("marketplace.personas.on") : t("marketplace.personas.off"));
  return (
    <dl class="marketplace-persona-facts">
      <div class="marketplace-persona-fact">
        <dt>{t("marketplace.personas.route")}</dt>
        <dd>{route()}</dd>
      </div>
      <div class="marketplace-persona-fact">
        <dt>{t("marketplace.personas.computerUse")}</dt>
        <dd>{onOff(props.persona.capabilities.computerUse)}</dd>
      </div>
      <div class="marketplace-persona-fact">
        <dt>{t("marketplace.personas.memory")}</dt>
        <dd>{onOff(props.persona.capabilities.memory)}</dd>
      </div>
    </dl>
  );
}

function PersonaTools(props: { persona: PersonaSummary }) {
  const { t } = useText();
  return (
    <div class="marketplace-persona-tools-block">
      <Text as="p" variant="body-sm" tone="muted">
        {t("marketplace.personas.tools")}
      </Text>
      <ul class="marketplace-persona-tools">
        <For each={props.persona.tools}>{(tool) => <li class="marketplace-persona-tool">{tool}</li>}</For>
      </ul>
    </div>
  );
}

function PersonaCard(props: { scope: MarketplaceScope; persona: PersonaSummary; onStarted: (result: PersonaStartResult) => void }) {
  const { t } = useText();
  const personas = () => props.scope.model.personas;
  const busy = () => personas()?.busy(props.persona.id) ?? false;
  const start = () => {
    void personas()
      ?.start(props.persona.id)
      .then((result) => {
        if (result) props.onStarted(result);
      });
  };
  return (
    <li class="marketplace-persona-card">
      <div class="marketplace-persona-head">
        <Heading as="h4" size="md" class="marketplace-persona-title">
          {props.persona.role}
        </Heading>
        <Button type="button" size="sm" disabled={busy()} onClick={start} data-cuelume-tap="select">
          {busy() ? t("marketplace.personas.starting", { role: props.persona.role }) : t("marketplace.personas.start")}
        </Button>
      </div>
      <Text as="p" variant="body-sm" tone="muted">
        {props.persona.summary}
      </Text>
      <PersonaFacts persona={props.persona} />
      <PersonaTools persona={props.persona} />
      <details class="marketplace-persona-instructions">
        <summary>{t("marketplace.personas.instructions")}</summary>
        <pre class="marketplace-persona-prompt">{props.persona.instructions}</pre>
      </details>
    </li>
  );
}

function StartedNotice(props: { scope: MarketplaceScope; result: PersonaStartResult }) {
  const { t } = useText();
  return (
    <div class="marketplace-persona-answer" role="status">
      <Text as="p" variant="body">
        {t("marketplace.personas.started", { name: props.result.name })}
      </Text>
      <div class="marketplace-persona-actions">
        <Button
          type="button"
          size="sm"
          onClick={() => props.scope.model.personas?.openAgent({ id: props.result.agentId, name: props.result.name })}
        >
          {t("marketplace.personas.openChat")}
        </Button>
      </div>
    </div>
  );
}

function Answer(props: { scope: MarketplaceScope; answer: PersonaResolutionView; onStarted: (r: PersonaStartResult) => void }) {
  const { t } = useText();
  return (
    <div class="marketplace-persona-answer" aria-live="polite">
      <Switch>
        <Match when={props.answer.kind === "matched" && props.answer} keyed>
          {(matched) => (
            <>
              <Text as="p" variant="body">
                {t("marketplace.personas.matched", { role: matched.persona.role })}
              </Text>
              <ul class="marketplace-persona-list">
                <PersonaCard scope={props.scope} persona={matched.persona} onStarted={props.onStarted} />
              </ul>
            </>
          )}
        </Match>
        <Match when={props.answer.kind === "ambiguous" && props.answer} keyed>
          {(ambiguous) => (
            <>
              <Text as="p" variant="body">
                {t("marketplace.personas.ambiguous")}
              </Text>
              <ul class="marketplace-persona-list">
                <For each={ambiguous.candidates}>
                  {(persona) => <PersonaCard scope={props.scope} persona={persona} onStarted={props.onStarted} />}
                </For>
              </ul>
            </>
          )}
        </Match>
        <Match when={props.answer.kind === "none" && props.answer} keyed>
          {(none) => (
            <>
              <Text as="p" variant="body">
                {t("marketplace.personas.noMatch", { request: none.request })}
              </Text>
              <Text as="p" variant="body-sm" tone="muted">
                {t("marketplace.personas.noMatchHint", { roles: none.knownRoles.join(", ") })}
              </Text>
            </>
          )}
        </Match>
      </Switch>
    </div>
  );
}

export function PersonaLibrary(props: { scope: MarketplaceScope }) {
  const { t } = useText();
  const personas = () => props.scope.model.personas;
  const [query, setQuery] = createSignal("");
  const [asking, setAsking] = createSignal(false);
  const [answer, setAnswer] = createSignal<PersonaResolutionView | null>(null);
  const [started, setStarted] = createSignal<PersonaStartResult | null>(null);
  const problemCount = () => personas()?.problems().length ?? 0;

  personas()?.read();
  const ask = (event: SubmitEvent) => {
    event.preventDefault();
    const request = query().trim();
    if (!request || asking()) return;
    setAsking(true);
    setStarted(null);
    void personas()
      ?.resolve(request)
      .then((resolution) => {
        if (resolution) setAnswer(resolution);
      })
      .finally(() => setAsking(false));
  };
  const onStarted = (result: PersonaStartResult) => setStarted(result);

  return (
    <div class="marketplace-view marketplace-browse marketplace-personas">
      <header class="marketplace-browse-head">
        <div class="marketplace-browse-copy">
          <Heading as="h3" size="lg" class="marketplace-browse-title">
            {t("marketplace.tab.personas")}
          </Heading>
          <Text as="p" variant="body" tone="muted">
            {t("marketplace.description.personas")}
          </Text>
        </div>
        <form class="marketplace-toolbar marketplace-persona-ask" onSubmit={ask}>
          <label class="search-field marketplace-search">
            <Search aria-hidden="true" />
            <Input
              type="search"
              aria-label={t("marketplace.personas.ask")}
              placeholder={t("marketplace.personas.askPlaceholder")}
              value={query()}
              onInput={(event) => setQuery(event.currentTarget.value)}
            />
          </label>
          <Button type="submit" size="sm" disabled={query().trim() === "" || asking()}>
            {t("marketplace.personas.askSubmit")}
          </Button>
        </form>
        <Show when={answer()}>{(resolution) => <Answer scope={props.scope} answer={resolution()} onStarted={onStarted} />}</Show>
        <Show when={started()}>{(result) => <StartedNotice scope={props.scope} result={result()} />}</Show>
      </header>
      <div class="marketplace-stack">
        <Show when={problemCount() > 0}>
          <Text as="p" variant="body-sm" tone="muted">
            {t("marketplace.personas.problems", { count: String(problemCount()) })}
          </Text>
        </Show>
        <Show
          when={(personas()?.items().length ?? 0) > 0}
          fallback={
            <Text as="p" variant="body" tone="muted">
              {t("marketplace.personas.empty")}
            </Text>
          }
        >
          <ul class="marketplace-persona-list">
            <For each={personas()?.items() ?? []}>
              {(persona) => <PersonaCard scope={props.scope} persona={persona} onStarted={onStarted} />}
            </For>
          </ul>
        </Show>
      </div>
    </div>
  );
}
