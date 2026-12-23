import { Button, Check, Spinner } from "@dani-dex/ui";
import { For, Match, Show, Switch } from "solid-js";
import { useText } from "../../text";
import { PluginIcon } from "../marketplace/PluginIcon";
import { UiBlockCard } from "./ui-blocks/UiBlockCard";

export type AppConnectionState = "checking" | "idle" | "queued" | "waiting" | "failed" | "connected";

export interface AppConnectionRow {
  slug: string;
  name: string;
  iconUrl: string;
  state: AppConnectionState;
}

export interface AppConnectionsCardProps {
  rows: readonly AppConnectionRow[];
  signedIn: boolean;
  stale: boolean;
  available: boolean;
  onConnect: (slugs: readonly string[]) => void;
  onOpenAgain: (slug: string) => void;
  onSkip: (slug: string) => void;
  onSignIn?: (() => void) | undefined;
  onRefresh: () => void;
}

const STATUS_KEYS = {
  checking: "chat.appConnections.checking",
  idle: "chat.appConnections.notConnected",
  queued: "chat.appConnections.queued",
  waiting: "chat.appConnections.waiting",
  failed: "chat.appConnections.failed",
} as const;

export function AppConnectionsCard(props: AppConnectionsCardProps) {
  const { t } = useText();
  const connected = () => props.rows.filter((row) => row.state === "connected").length;
  const open = () => props.rows.filter((row) => row.state === "idle" || row.state === "failed").map((row) => row.slug);
  const canConnect = () => props.available && props.signedIn;
  return (
    <UiBlockCard
      class="app-connections-card"
      status="pending"
      title={t("chat.appConnections.title")}
      subtitle={t("chat.appConnections.count", { connected: connected(), total: props.rows.length })}
      actions={
        <Switch>
          <Match when={props.available && !props.signedIn && props.onSignIn}>
            {(signIn) => (
              <Button type="button" size="sm" onClick={() => signIn()()}>
                {t("chat.appConnections.signIn")}
              </Button>
            )}
          </Match>
          <Match when={canConnect() && open().length > 1}>
            <Button type="button" size="sm" onClick={() => props.onConnect(open())}>
              {t("chat.appConnections.connectAll", { count: open().length })}
            </Button>
          </Match>
        </Switch>
      }
    >
      <ul class="app-connections-list">
        <For each={props.rows} keyed={(row) => row.slug}>
          {(row) => (
            <li class="app-connections-row" data-state={row().state}>
              <PluginIcon iconUrl={row().iconUrl} class="app-connections-icon" />
              <span class="app-connections-text">
                <span class="app-connections-name">{row().name}</span>
                <Show when={row().state !== "connected"}>
                  <span class="app-connections-status" role="status">
                    {t(STATUS_KEYS[statusOf(row().state)])}
                  </span>
                </Show>
              </span>
              <span class="app-connections-actions">
                <Switch>
                  <Match when={row().state === "connected"}>
                    <span class="app-connections-done">
                      <Check aria-hidden="true" />
                      {t("marketplace.app.connected")}
                    </span>
                  </Match>
                  <Match when={row().state === "checking"}>
                    <Spinner size="sm" />
                  </Match>
                  <Match when={canConnect() && row().state === "waiting"}>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      aria-label={t("chat.appConnections.openAgainNamed", { name: row().name })}
                      onClick={() => props.onOpenAgain(row().slug)}
                    >
                      {t("chat.appConnections.openAgain")}
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      aria-label={t("chat.appConnections.skipNamed", { name: row().name })}
                      onClick={() => props.onSkip(row().slug)}
                    >
                      {t("uiBlock.skip")}
                    </Button>
                  </Match>
                  <Match when={canConnect() && row().state === "queued"}>
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      aria-label={t("chat.appConnections.skipNamed", { name: row().name })}
                      onClick={() => props.onSkip(row().slug)}
                    >
                      {t("uiBlock.skip")}
                    </Button>
                  </Match>
                  <Match when={canConnect()}>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      aria-label={t("marketplace.app.connectNamed", { name: row().name })}
                      onClick={() => props.onConnect([row().slug])}
                    >
                      {t("marketplace.app.connect")}
                    </Button>
                  </Match>
                </Switch>
              </span>
            </li>
          )}
        </For>
      </ul>
      <Switch>
        <Match when={!props.available}>
          <p class="app-connections-note">{t("chat.appConnections.unavailable")}</p>
        </Match>
        <Match when={!props.signedIn}>
          <p class="app-connections-note">{t("chat.appConnections.signInFirst")}</p>
        </Match>
        <Match when={props.stale}>
          <p class="app-connections-note">
            {t("chat.appConnections.stale")}{" "}
            <Button type="button" variant="link" size="sm" onClick={() => props.onRefresh()}>
              {t("chat.appConnections.refresh")}
            </Button>
          </p>
        </Match>
      </Switch>
    </UiBlockCard>
  );
}

function statusOf(state: AppConnectionState): keyof typeof STATUS_KEYS {
  return state === "connected" ? "idle" : state;
}
