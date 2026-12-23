import { DEFAULT_DYNAMIC_ISLAND_PREFERENCE, IDLE_DYNAMIC_ISLAND_PRESENTATION } from "@dani-dex/contracts/ipc";
import { translateFor } from "@dani-dex/i18n";
import { fireEvent, render, waitFor } from "@solidjs/testing-library";
import { afterEach, describe, expect, it, vi } from "vitest";

afterEach(() => vi.unstubAllGlobals());

describe("Dynamic island auto-hide", () => {
  it("reveals on pointer entry and tucks again on exit", async () => {
    const port = {
      setInteractive: vi.fn(async () => undefined),
      setInputRegion: vi.fn(async () => undefined),
      performHaptic: vi.fn(async () => undefined),
      getPreference: vi.fn(async () => ({ ...DEFAULT_DYNAMIC_ISLAND_PREFERENCE, autoHide: true, idleVisible: true })),
      getPresentation: vi.fn(async () => IDLE_DYNAMIC_ISLAND_PRESENTATION),
      onPreference: vi.fn(() => () => undefined),
      onPresentation: vi.fn(() => () => undefined),
      onGeometry: vi.fn(() => () => undefined),
    };
    vi.stubGlobal("daniDex", { dynamicIsland: port });
    vi.spyOn(navigator, "platform", "get").mockReturnValue("Linux");
    const { DynamicIslandSurface } = await import("./DynamicIslandSurface");
    vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(() => new DOMRect(20, 0, 120, 6));
    const { container, queryByRole } = render(() => <DynamicIslandSurface />);
    const tuck = () => container.querySelector(".dynamic-island-tuck");
    const island = () => queryByRole("region", { name: translateFor("en")("island.label.idle") });
    await waitFor(() => expect(tuck()).not.toBeNull());
    expect(island()).toBeNull();
    await waitFor(() => expect(port.setInputRegion).toHaveBeenCalledWith([{ x: 20, y: 0, width: 120, height: 6 }]));
    const trigger = tuck();
    if (!trigger) throw new Error("Missing hover trigger");
    fireEvent.mouseOver(trigger);
    await waitFor(() => expect(island()).toBeInTheDocument());
    expect(port.setInteractive).toHaveBeenCalledWith({ interactive: true, keyboard: false });
    const contents = island();
    if (!contents) throw new Error("Missing island contents");
    fireEvent.mouseOut(contents, { relatedTarget: document.body });
    await waitFor(() => expect(tuck()).not.toBeNull());
    await waitFor(() => expect(port.setInteractive).toHaveBeenLastCalledWith({ interactive: false, keyboard: false }));
  });
});
