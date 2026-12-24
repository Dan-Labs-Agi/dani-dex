import { children, Show } from "solid-js";
import { useText } from "../../text";
import type { PageRailParts } from "../window/PageRail";
import { AwayCard } from "./AwayCard";
import { RunningNow } from "./RunningNow";
import { SidebarDialogs } from "./SidebarDialogs";
import { SidebarFrame } from "./SidebarFrame";
import { SidebarNavItems, SidebarScroller } from "./SidebarNav";
import { SidebarNewMenu } from "./SidebarNewMenu";
import { SidebarSearch } from "./SidebarSearch";
import { SidebarTabs } from "./SidebarTabs";
import { SidebarTopbar } from "./SidebarTopbar";
import { createSidebarScope, SidebarScopeContext } from "./sidebar-scope";
import type { SidebarProps } from "./sidebar-types";

export function Sidebar(props: SidebarProps) {
  const { t } = useText();
  const scope = createSidebarScope(props);
  const runningNow = children(() => (
    <Show when={props.runningNow}>
      {(running) => (
        <RunningNow
          running={running()}
          agents={props.agents}
          open={scope.runningNowOpen()}
          onOpenChange={scope.setRunningNowOpen}
        />
      )}
    </Show>
  ));
  const awayCard = () => (
    <Show when={props.compact ? undefined : props.away}>
      {(away) => <AwayCard away={away()} agents={props.agents} onDecide={() => scope.setRunningNowOpen(true)} />}
    </Show>
  );
  const railAndList = () => (
    <>
      {awayCard()}

      <SidebarSearch />

      <SidebarTabs>
        <SidebarScroller as="nav">
          <SidebarNavItems />
        </SidebarScroller>
      </SidebarTabs>
    </>
  );
  const oneSidebar = (rail: PageRailParts) => (
    <>
      <SidebarSearch />

      <SidebarScroller as="div">
        <div ref={scope.scrollFades.watch} class="sidebar-page-rows">
          <SidebarNewMenu />
          {rail.pages()}
        </div>
        <Show when={!props.compact}>{runningNow()}</Show>
        {awayCard()}
        <SidebarTabs>
          <nav class="sidebar-list" aria-label={t("sidebar.nav.label")}>
            <SidebarNavItems />
          </nav>
        </SidebarTabs>
      </SidebarScroller>
    </>
  );
  return (
    <SidebarScopeContext value={scope}>
      <SidebarFrame compact={props.compact}>
        <SidebarTopbar runningNow={runningNow()} />

        <Show when={props.pageRail} keyed fallback={railAndList()}>
          {(rail) => oneSidebar(rail)}
        </Show>

        <Show when={!props.compact}>
          {props.footer}
          {props.pageRail?.foot()}
        </Show>

        <SidebarDialogs />
      </SidebarFrame>
    </SidebarScopeContext>
  );
}
