import { Button, Check, CircleAlert } from "@dani-dex/ui";
import { createSignal, createUniqueId, For, Show } from "solid-js";
import type { AgentProfile } from "../../data";
import { useText } from "../../text";
import { PlaceRow } from "./RunningNow";
import { SidebarWaitIcon } from "./SidebarAgentIndicator";
import { SIDEBAR_WAIT_TITLE } from "./sidebar-filtering";
import type { SidebarAway, SidebarAwayRow } from "./sidebar-types";

const SHOWN_ROWS = 4;

export function AwayCard(props: { away: SidebarAway; agents: readonly AgentProfile[]; onDecide: () => void }) {
  const { t } = useText();
  const titleId = createUniqueId();
  const [all, setAll] = createSignal(false);
  const rows = () => props.away.rows;
  const shown = () => (all() ? rows() : rows().slice(0, SHOWN_ROWS));
  const folded = () => rows().length - SHOWN_ROWS;
  const count = (outcome: SidebarAwayRow["outcome"]) => rows().filter((row) => row.outcome === outcome).length;
  return (
    <section class="sidebar-away" aria-labelledby={titleId}>
      <h2 id={titleId} class="sidebar-away-title">
        {t("sidebar.away.title")}
      </h2>
      <p class="sidebar-away-counts" role="status">
        <Show when={count("waiting")}>
          {(waiting) => (
            <span data-waiting="">
              {t(props.away.more ? "sidebar.runningNow.needsYouMore" : "sidebar.runningNow.needsYou", {
                count: waiting(),
              })}
            </span>
          )}
        </Show>
        <Show when={count("failed")}>
          {(failed) => <span data-failed="">{t("sidebar.away.failed", { count: failed() })}</span>}
        </Show>
        <Show when={count("finished")}>
          {(finished) => <span>{t("sidebar.away.done", { count: finished() })}</span>}
        </Show>
      </p>
      <ul class="sidebar-away-list">
        <For each={shown()} keyed={(row) => row.key}>
          {(row) => (
            <AwayRow
              row={row()}
              agents={props.agents}
              onAction={() => (row().request?.choice ? props.onDecide() : props.away.onOpen(row().place))}
            />
          )}
        </For>
      </ul>
      <div class="sidebar-away-actions">
        <Show when={folded() > 0}>
          <Button
            variant="ghost"
            size="xs"
            type="button"
            aria-expanded={all() ? "true" : "false"}
            onClick={() => setAll((open) => !open)}
          >
            {all() ? t("sidebar.threads.less") : t("sidebar.threads.more", { count: folded() })}
          </Button>
        </Show>
        <Button variant="secondary" size="xs" type="button" onClick={() => props.away.onClose()}>
          {t("sidebar.away.close")}
        </Button>
      </div>
    </section>
  );
}

function AwayRow(props: { row: SidebarAwayRow; agents: readonly AgentProfile[]; onAction: () => void }) {
  const { t, sourceText, errorMessage } = useText();
  const state = () => {
    const { outcome, request } = props.row;
    if (request) return t(SIDEBAR_WAIT_TITLE[request.reason]);
    return t(outcome === "failed" ? "sidebar.away.rowFailed" : "sidebar.away.rowDone");
  };
  const words = () => {
    const { detail, outcome } = props.row;
    if (!detail) return state();
    if (outcome === "failed") return errorMessage(detail, state());
    return outcome === "waiting" ? sourceText(detail) : detail;
  };
  const told = () => words() !== state();
  return (
    <PlaceRow
      place={props.row.place}
      agents={props.agents}
      decide={props.row.outcome === "waiting"}
      onOpen={props.onAction}
    >
      <span
        class="sidebar-running-now-state"
        data-waiting={props.row.outcome === "waiting" ? "" : undefined}
        data-failed={props.row.outcome === "failed" ? "" : undefined}
        title={told() ? t("sidebar.state.waitingDetail", { state: state(), detail: words() }) : undefined}
      >
        <Show
          when={props.row.request}
          fallback={props.row.outcome === "failed" ? <CircleAlert aria-hidden="true" /> : <Check aria-hidden="true" />}
        >
          {(request) => <SidebarWaitIcon reason={request().reason} />}
        </Show>
        <Show when={told()}>
          <span class="sr-only">{state()}</span>
        </Show>
        <span class="sidebar-running-now-doing" dir="auto">
          {words()}
        </span>
      </span>
    </PlaceRow>
  );
}
