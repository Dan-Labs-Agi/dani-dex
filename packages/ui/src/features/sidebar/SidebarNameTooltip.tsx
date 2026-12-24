import { Badge } from "@dani-dex/ui";
import type { JSX } from "@solidjs/web";
import { Show } from "solid-js";
import { useText } from "../../text";
import { SidebarRowTooltip } from "./SidebarRowTooltip";
import { sidebarAgentStateLabel } from "./sidebar-filtering";
import { useSidebarScope } from "./sidebar-scope";
import type { SidebarAgentState } from "./sidebar-types";

const SIDEBAR_NAME_TOOLTIP_OPEN_DELAY = 150;
export const ONE_SIDEBAR_NAME_TOOLTIP_OPEN_DELAY = 350;

interface SidebarRowFactsProps {
  name: string;
  title?: string | undefined;
  preview?: string | undefined;
  detail?: string | undefined;
  state?: SidebarAgentState | undefined;
  time?: string | undefined;
}

export function SidebarRowFacts(facts: SidebarRowFactsProps) {
  const { oneSidebar } = useSidebarScope();
  const { t, format } = useText();
  const detail = () =>
    oneSidebar()
      ? [facts.state ? sidebarAgentStateLabel(facts.state, t, format) : facts.detail, facts.time]
          .filter(Boolean)
          .join(" \u00b7 ")
      : facts.detail;
  return (
    <>
      <span class="sidebar-name-tooltip-heading">
        <span class="sidebar-name-tooltip-name" dir="auto">
          {facts.name}
        </span>
        <Show when={facts.title?.trim()}>
          {(title) => (
            <Badge class="agent-role-badge">
              <span dir="auto">{title()}</span>
            </Badge>
          )}
        </Show>
      </span>
      <Show when={facts.preview?.trim()}>
        {(preview) => (
          <span class="sidebar-name-tooltip-preview" dir="auto">
            {preview()}
          </span>
        )}
      </Show>
      <Show when={detail()}>{(text) => <span class="sidebar-name-tooltip-detail">{text()}</span>}</Show>
    </>
  );
}

export function SidebarNameTooltip(
  tooltipProps: SidebarRowFactsProps & {
    focusOnly?: boolean | undefined;
    menuOpen?: boolean | undefined;
    children: JSX.Element;
  },
) {
  const { oneSidebar, props } = useSidebarScope();
  return (
    <SidebarRowTooltip
      enabled={props.compact === true || oneSidebar()}
      openDelay={oneSidebar() ? ONE_SIDEBAR_NAME_TOOLTIP_OPEN_DELAY : SIDEBAR_NAME_TOOLTIP_OPEN_DELAY}
      focusOnly={tooltipProps.focusOnly}
      menuOpen={tooltipProps.menuOpen}
      class="sidebar-name-tooltip"
      content={
        <SidebarRowFacts
          name={tooltipProps.name}
          title={tooltipProps.title}
          preview={tooltipProps.preview}
          detail={tooltipProps.detail}
          state={tooltipProps.state}
          time={tooltipProps.time}
        />
      }
    >
      {tooltipProps.children}
    </SidebarRowTooltip>
  );
}
