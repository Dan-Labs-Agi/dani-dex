import { describe, expect, it, vi } from "vitest";
import { type FollowableMainWindow, followMainWindow, MAIN_WINDOW_FOLLOW_EVENTS } from "./main-window-follow";

function fakeWindow(): { window: FollowableMainWindow; listeners: Map<string, () => void> } {
  const listeners = new Map<string, () => void>();
  return {
    listeners,
    window: {
      on: (event: string, listener: () => void) => {
        listeners.set(event, listener);
      },
    },
  };
}

describe("following the main window", () => {
  it("listens for every event that changes where its top row is", () => {
    const { window, listeners } = fakeWindow();
    expect(followMainWindow(window, new Set(), () => {})).toBe(true);
    expect([...listeners.keys()].sort()).toEqual([
      "enter-full-screen",
      "leave-full-screen",
      "maximize",
      "moved",
      "resized",
      "unmaximize",
    ]);
  });

  it("includes the two events a maximised or full-screen window fires instead of a resize", () => {
    expect(MAIN_WINDOW_FOLLOW_EVENTS).toContain("enter-full-screen");
    expect(MAIN_WINDOW_FOLLOW_EVENTS).toContain("maximize");
  });

  it("calls back when the window moves", () => {
    const { window, listeners } = fakeWindow();
    const follow = vi.fn();
    followMainWindow(window, new Set(), follow);
    listeners.get("moved")?.();
    expect(follow).toHaveBeenCalledTimes(1);
  });

  it("does not register a second time for the same window", () => {
    const { window, listeners } = fakeWindow();
    const followed = new Set<FollowableMainWindow>();
    followMainWindow(window, followed, () => {});
    const before = listeners.size;
    expect(followMainWindow(window, followed, () => {})).toBe(false);
    expect(listeners.size).toBe(before);
  });

  it("does nothing when there is no main window yet", () => {
    expect(followMainWindow(null, new Set(), () => {})).toBe(false);
  });

  it("follows a replacement window on its own", () => {
    const first = fakeWindow();
    const second = fakeWindow();
    const followed = new Set<FollowableMainWindow>();
    followMainWindow(first.window, followed, () => {});
    expect(followMainWindow(second.window, followed, () => {})).toBe(true);
    expect([...second.listeners.keys()].sort()).toEqual([...MAIN_WINDOW_FOLLOW_EVENTS].sort());
  });
});
