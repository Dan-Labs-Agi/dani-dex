import { DEFAULT_DYNAMIC_ISLAND_PREFERENCE, IDLE_DYNAMIC_ISLAND_PRESENTATION } from "@openbot/contracts/ipc";
import { fireEvent, render, waitFor } from "@solidjs/testing-library";
import { describe, expect, it, vi } from "vitest";
import { DynamicIslandSurface } from "./DynamicIslandSurface";

vi.mock("@openbot/ui/features/dynamic-island/OpenBotDynamicIsland", () => ({
  OpenBotDynamicIsland: () => <div class="dynamic-island-shell">Island contents</div>,
}));
vi.mock("@openbot/ui/text", () => ({ useText: () => ({ t: (key: string) => key }) }));
vi.mock("../../send-shortcut-preference", () => ({ currentDevicePlatform: () => "linux" }));
const port = vi.hoisted(() => ({
  setInteractive: vi.fn(async () => undefined),
  setInputRegion: vi.fn(async () => undefined),
  performHaptic: vi.fn(async () => undefined),
  getPreference: vi.fn(async () => ({ ...DEFAULT_DYNAMIC_ISLAND_PREFERENCE, autoHide: true, idleVisible: true })),
  getPresentation: vi.fn(async () => IDLE_DYNAMIC_ISLAND_PRESENTATION),
  onPreference: vi.fn(() => () => undefined),
  onPresentation: vi.fn(() => () => undefined),
  onGeometry: vi.fn(() => () => undefined),
}));
vi.mock("./dynamic-island-port", () => ({ dynamicIslandPort: () => ({ dynamicIsland: port }) }));

describe("Dynamic island auto-hide", () => {
  it("reveals on pointer entry and tucks again on exit", async () => {
    Object.defineProperty(Element.prototype, "getAnimations", { configurable: true, value: () => [] });
    vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(() => new DOMRect(20, 0, 120, 6));
    const { container, queryByText } = render(() => <DynamicIslandSurface />);
    const tuck = () => container.querySelector(".dynamic-island-tuck");
    await waitFor(() => expect(tuck()).not.toBeNull());
    expect(queryByText("Island contents")).toBeNull();
    await waitFor(() => expect(port.setInputRegion).toHaveBeenCalledWith([{ x: 20, y: 0, width: 120, height: 6 }]));
    const trigger = tuck();
    if (!trigger) throw new Error("Missing hover trigger");
    fireEvent.mouseOver(trigger);
    await waitFor(() => expect(queryByText("Island contents")).toBeInTheDocument());
    expect(port.setInteractive).toHaveBeenCalledWith({ interactive: true, keyboard: false });
    const contents = queryByText("Island contents");
    if (!contents) throw new Error("Missing island contents");
    fireEvent.mouseOut(contents, { relatedTarget: document.body });
    await waitFor(() => expect(tuck()).not.toBeNull());
    await waitFor(() => expect(port.setInteractive).toHaveBeenLastCalledWith({ interactive: false, keyboard: false }));
  });
});
