import type { BrowserTarget } from "@dani-dex/contracts/ipc";
import type { BrowserCdpEngine } from "../browser/browser-cdp";
import { runCauseEffect } from "../effect-boundary";
import type { BrowserReplayPort } from "./teach-browser-executor";

const STEP_MS = 10_000;
/** How long a taught target gets to show up before the replay calls it missing. */
const PRESENT_MS = 2_500;
const SCROLL_PIXELS = 600;

/** The replay port on a real tab. Every call goes through the same engine the agent's browser tools use. */
export function engineReplayPort(engine: BrowserCdpEngine): BrowserReplayPort {
  const deadline = () => Date.now() + STEP_MS;
  return {
    exists: (target: BrowserTarget) =>
      runCauseEffect(engine.waitFor({ target }, PRESENT_MS)).then(
        () => true,
        () => false,
      ),
    click: (target, clickCount) => runCauseEffect(engine.click(target, { clickCount }, deadline())),
    type: (target, text) => runCauseEffect(engine.type(target, text, { mode: "replace" }, deadline())),
    press: (key) => runCauseEffect(engine.press(key, undefined, deadline())),
    select: (target, option) => runCauseEffect(engine.selectOption(target, [option], deadline())),
    scroll: (direction) =>
      runCauseEffect(engine.scroll(undefined, 0, direction === "up" ? -SCROLL_PIXELS : SCROLL_PIXELS, deadline())),
    navigate: (url) => runCauseEffect(engine.navigate(url)),
  };
}
