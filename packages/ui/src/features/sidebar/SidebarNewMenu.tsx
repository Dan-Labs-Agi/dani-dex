import { Bot, DropdownMenu, FolderPlus, Hash, Plus } from "@dani-dex/ui";
import { Show } from "solid-js";
import { useText } from "../../text";
import { RailName } from "../window/RailName";
import { PlusIcon } from "./SidebarIcons";
import { useSidebarScope } from "./sidebar-scope";

export function SidebarNewMenu() {
  const { layoutMutable, props, startCreateSection } = useSidebarScope();
  const { t } = useText();
  const rowName = () => {
    if (props.createSupported !== false) return t("sidebar.new.agent");
    return props.onCreateChannel ? t("sidebar.new.channel") : t("sidebar.new.section");
  };
  return (
    <Show when={props.createSupported !== false || props.onCreateChannel || layoutMutable()}>
      <DropdownMenu.Root placement={props.pageRail ? "right-start" : "bottom-end"} gutter={props.pageRail ? 10 : 4}>
        <DropdownMenu.Trigger
          class={props.pageRail ? "window-rail-button" : "sidebar-icon-button sidebar-new-button no-drag"}
          aria-label={props.onCreateChannel ? t("sidebar.new.menuWithChannel") : t("sidebar.new.menu")}
          aria-hidden={props.compact ? "true" : undefined}
          tabindex={props.compact ? -1 : 0}
        >
          <Show when={props.pageRail} fallback={<PlusIcon />}>
            <Plus aria-hidden="true" />
            <RailName>{rowName()}</RailName>
          </Show>
        </DropdownMenu.Trigger>
        <DropdownMenu.Portal>
          <DropdownMenu.Content>
            <Show when={props.createSupported !== false}>
              <DropdownMenu.Item onSelectAfterClose={props.onCreateAgent}>
                <Bot aria-hidden="true" />
                {t("sidebar.new.agent")}
              </DropdownMenu.Item>
            </Show>
            <Show when={props.onCreateChannel}>
              <DropdownMenu.Item onSelectAfterClose={() => props.onCreateChannel?.()}>
                <Hash aria-hidden="true" />
                {t("sidebar.new.channel")}
              </DropdownMenu.Item>
            </Show>
            <Show when={layoutMutable()}>
              <DropdownMenu.Item onSelectAfterClose={() => startCreateSection()}>
                <FolderPlus aria-hidden="true" />
                {t("sidebar.new.section")}
              </DropdownMenu.Item>
            </Show>
          </DropdownMenu.Content>
        </DropdownMenu.Portal>
      </DropdownMenu.Root>
    </Show>
  );
}
