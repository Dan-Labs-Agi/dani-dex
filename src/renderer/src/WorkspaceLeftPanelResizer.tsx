import { PanelResizer } from "@dani-dex/ui/components/PanelResizer";
import { useText } from "@dani-dex/ui/text";
import { savePanelWidth } from "./components/panel-width-storage";
import { useLayout } from "./layout";
import {
  LEFT_PANEL_COLLAPSE_THRESHOLD,
  LEFT_PANEL_COMPACT,
  LEFT_PANEL_DEFAULT,
  LEFT_PANEL_EXPAND_THRESHOLD,
  LEFT_PANEL_MAX,
  LEFT_PANEL_MIN,
  LEFT_PANEL_STORAGE_KEY,
  ONE_SIDEBAR_CLOSE_THRESHOLD,
  ONE_SIDEBAR_MIN,
  ONE_SIDEBAR_OPEN_THRESHOLD,
} from "./layout-constants";

export function WorkspaceLeftPanelResizer() {
  const layout = useLayout();
  const { t } = useText();

  return (
    <PanelResizer
      class="left-panel-resizer"
      label={t("app.leftPanel.resize")}
      controls="agent-sidebar"
      direction="left"
      value={layout.leftPanelWidth()}
      defaultValue={LEFT_PANEL_DEFAULT}
      min={layout.oneSidebar() ? ONE_SIDEBAR_MIN : LEFT_PANEL_MIN}
      max={LEFT_PANEL_MAX}
      onResize={layout.setLeftPanelWidth}
      onResizeEnd={(value) => savePanelWidth(LEFT_PANEL_STORAGE_KEY, value)}
      snap={{
        compactValue: layout.oneSidebar() ? 0 : LEFT_PANEL_COMPACT,
        compact: layout.leftPanelCompact(),
        collapseThreshold: layout.oneSidebar() ? ONE_SIDEBAR_CLOSE_THRESHOLD : LEFT_PANEL_COLLAPSE_THRESHOLD,
        expandThreshold: layout.oneSidebar() ? ONE_SIDEBAR_OPEN_THRESHOLD : LEFT_PANEL_EXPAND_THRESHOLD,
        onCompactChange: (compact) => {
          if (!compact) layout.expandSidebar();
          else if (layout.oneSidebar()) layout.setSidebarClosed(true);
          else layout.setSidebarCollapsed(true);
        },
      }}
    />
  );
}
